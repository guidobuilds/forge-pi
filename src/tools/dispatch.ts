import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import type { AgentDefinition } from "../agents/schema.js";
import type { ForgeConfig, ThinkingLevel } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { resolveSelection, type ModelRef } from "../models/resolve.js";
import { RpcClient, type RpcEvent, type RpcUsage } from "../runner/rpc-client.js";
import { buildChildArgs, createSessionDir, DEFAULT_EXTENSION_PATH } from "../runner/spawn.js";
import {
  applyRunEvent,
  createRun,
  finishRun,
  isActiveRun,
  type RunRecord,
  type RunStatus,
  type RunUsage,
  writeRun,
} from "../state/runs.js";
import { resolveSlug } from "../state/store.js";
import { forgeStatusLabel, onSessionReset, setActiveRuns } from "../state/forge-session.js";
import { formatDispatchHeading, formatDispatchTasks } from "../ui/dispatch-block.js";
import { formatRunRows, formatRunSummary } from "../ui/run-row.js";

export interface DispatchResult {
  agent: string;
  status: "success" | "error";
  text?: string;
  error?: string;
  model?: string;
  thinking?: string;
  usage?: RpcUsage;
}

export interface DispatchDetails {
  runs: RunRecord[];
  results: DispatchResult[];
}

export interface DispatchAgentOptions {
  agent: AgentDefinition;
  prompt: string;
  cwd: string;
  command: string;
  argsPrefix?: string[];
  env?: NodeJS.ProcessEnv;
  noMcp?: boolean;
  slug?: string;
  extensionPath?: string;
  sessionRoot?: string;
  totalTimeoutMs: number;
  stallTimeoutMs: number;
  selection?: {
    provider?: string;
    id?: string;
    thinking?: ThinkingLevel;
  };
  name?: string;
  signal?: AbortSignal;
  onSpawn?: (pid: number | undefined, sessionDir: string) => void;
  onEvent?: (event: Record<string, unknown>) => void;
}

interface TaskInput {
  agent: string;
  prompt: string;
  model?: string;
  thinking?: string;
  effort?: string;
}

export interface DispatchInput {
  agent?: string;
  prompt?: string;
  parallel?: TaskInput[];
  model?: string;
  thinking?: string;
  effort?: string;
}

interface DispatchContext {
  model?: { provider: string; id: string };
  thinkingLevel?: string;
  modelRegistry?: {
    getAvailable?: () => Array<{ provider: string; id: string }>;
  };
  scopedModels?: Array<{ model: { provider: string; id: string } }>;
  ui?: {
    setStatus?: (key: string, value: string | undefined) => void;
    setWidget?: (key: string, lines: string[] | undefined) => void;
  };
}

type ToolUpdate = (partial: { content: Array<{ type: "text"; text: string }>; details: DispatchDetails }) => void;

function toModelRef(model: { provider: string; id: string }): ModelRef {
  return { provider: model.provider, id: model.id, label: `${model.provider}/${model.id}` };
}

function availableModels(ctx: DispatchContext | undefined): ModelRef[] {
  if (!ctx) return [];
  const scoped = ctx.scopedModels?.map((entry) => toModelRef(entry.model)) ?? [];
  if (scoped.length > 0) return scoped;
  return ctx.modelRegistry?.getAvailable?.().map(toModelRef) ?? [];
}

function parentSelection(ctx: DispatchContext | undefined): {
  model?: ModelRef;
  thinkingLevel?: ThinkingLevel;
} {
  if (!ctx) return {};
  return {
    model: ctx.model ? toModelRef(ctx.model) : undefined,
    thinkingLevel: ctx.thinkingLevel as ThinkingLevel | undefined,
  };
}

function normalizeTasks(input: DispatchInput): TaskInput[] {
  if (input.parallel && input.parallel.length > 0) return input.parallel;
  if (input.agent && input.prompt) return [{ agent: input.agent, prompt: input.prompt }];
  throw new Error("Provide either agent+prompt or a non-empty parallel array.");
}

function usageSummary(usage: RpcUsage | undefined): RunUsage | undefined {
  if (!usage) return undefined;
  return {
    input: usage.input,
    output: usage.output,
    cacheRead: usage.cacheRead,
    cacheWrite: usage.cacheWrite,
    total: usage.total,
    cost: usage.cost,
  };
}

function statusFromResult(result: DispatchResult, aborted: boolean): RunStatus {
  if (aborted) return "aborted";
  if (result.status === "success") return "completed";
  const error = result.error ?? "";
  if (/stalled/i.test(error)) return "stalled";
  if (/timed out/i.test(error)) return "timeout";
  if (/aborted|SIGTERM|SIGKILL/i.test(error)) return "aborted";
  return "failed";
}

export async function dispatchAgent(options: DispatchAgentOptions): Promise<DispatchResult> {
  if (options.signal?.aborted) {
    return { agent: options.agent.name, status: "error", error: "The dispatch was aborted before it started" };
  }

  const sessionDir = createSessionDir(options.agent.name, options.sessionRoot ?? options.cwd);
  const args = [
    ...(options.argsPrefix ?? []),
    ...buildChildArgs({
      agent: {
        name: options.agent.name,
        instructions: options.agent.instructions,
        tools: options.agent.tools,
        excludeTools: options.agent.excludeTools,
        model: options.agent.model,
        thinking: options.agent.thinking,
      },
      sessionDir,
      noMcp: options.noMcp,
      extensionPath: options.extensionPath ?? DEFAULT_EXTENSION_PATH,
      selection: options.selection,
      name: options.name,
    }),
  ];

  if (options.signal?.aborted) {
    return { agent: options.agent.name, status: "error", error: "The dispatch was aborted before it started" };
  }

  const rpc = new RpcClient({
    command: options.command,
    args,
    cwd: options.cwd,
    env: {
      ...process.env,
      ...options.env,
      FORGE_PI_CHILD: "1",
      FORGE_PI_AGENT: options.agent.name,
      FORGE_PI_SLUG: options.slug ?? "",
      FORGE_PI_ROOT: options.cwd,
    },
    totalTimeoutMs: options.totalTimeoutMs,
    stallTimeoutMs: options.stallTimeoutMs,
  });

  options.onSpawn?.(rpc.pid, sessionDir);
  if (options.onEvent) {
    rpc.on("event", (event: RpcEvent) => options.onEvent?.(event as Record<string, unknown>));
  }

  const onAbort = () => {
    rpc.abortAndWait();
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const text = await rpc.prompt(options.prompt);
    if (options.signal?.aborted || rpc.getStopReason() === "aborted") {
      return {
        agent: options.agent.name,
        status: "error",
        text,
        error: "The dispatch was aborted",
        model: rpc.getModel(),
        thinking: options.selection?.thinking,
        usage: rpc.getUsage(),
      };
    }
    return {
      agent: options.agent.name,
      status: "success",
      text,
      model: rpc.getModel(),
      thinking: options.selection?.thinking,
      usage: rpc.getUsage(),
    };
  } catch (error) {
    const message = (error as Error).message;
    return {
      agent: options.agent.name,
      status: "error",
      error: options.signal?.aborted ? "The dispatch was aborted" : message,
      model: rpc.getModel(),
      thinking: options.selection?.thinking,
      usage: rpc.getUsage(),
    };
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
    rpc.dispose();
  }
}

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

const activeRuns = new Map<string, RunRecord>();
// The map is module-level, so it would survive resetForgeSession and
// resurrect a phantom "N running" count after a session shutdown. Clear it
// through the forge-session reset hook so both owners reset together.
onSessionReset(() => {
  activeRuns.clear();
});

function refreshUi(ctx: DispatchContext | undefined): void {
  if (!ctx?.ui) return;
  const active = [...activeRuns.values()].filter((run) => isActiveRun(run));
  if (active.length === 0) {
    setActiveRuns(0);
    ctx.ui.setStatus?.("forge", forgeStatusLabel());
    ctx.ui.setWidget?.("forge-runs", undefined);
    return;
  }
  setActiveRuns(active.length);
  ctx.ui.setStatus?.("forge", forgeStatusLabel());
  ctx.ui.setWidget?.("forge-runs", formatRunRows(active, { max: 3 }));
}

function summary(runs: RunRecord[]): string {
  // The streaming content text and the collapsed inline block share ONE
  // aggregate line; the per-run rows live only in the forge-runs widget and
  // the Ctrl+O expansion (docs/visibility.md).
  return formatRunSummary(runs);
}

/**
 * Number of runs currently tracked in the module-level map. A seam for the
 * "single owner + shutdown resets everything" tests; it stays zero whenever no
 * dispatch is in flight.
 */
export function activeRunCount(): number {
  return activeRuns.size;
}

export function registerDispatchTool(
  pi: ForgeExtensionApi,
  options: { root: string; config: ForgeConfig },
): void {
  pi.registerTool({
    name: "forge_dispatch",
    label: "Forge dispatch",
    description:
      "Dispatch a task to a Forge subagent (forge-worker, forge-planner, forge-seeker or forge-adversary). " +
      "Pass effort low|medium|high to let the harness choose the configured profile, or model/thinking to override it. " +
      "Use parallel only for independent work.",
    promptSnippet: "Delegate work to a Forge subagent, optionally with an effort level or explicit model.",
    promptGuidelines: [
      "Use forge_dispatch for all Forge subagent work; do not do worker work inline.",
      "Pass effort low|medium|high on each dispatch. Pass model only with an ID from forge_status.models.available, never invent one.",
    ],
    parameters: Type.Object({
      agent: Type.Optional(Type.String()),
      prompt: Type.Optional(Type.String()),
      parallel: Type.Optional(
        Type.Array(
          Type.Object({
            agent: Type.String(),
            prompt: Type.String(),
            model: Type.Optional(Type.String()),
            thinking: Type.Optional(Type.String()),
            effort: Type.Optional(Type.String()),
          }),
        ),
      ),
      model: Type.Optional(Type.String()),
      thinking: Type.Optional(Type.String()),
      effort: Type.Optional(Type.String()),
    }),
    execute: async (...args: unknown[]) => {
      const [_toolCallId, params, signal, onUpdate, rawContext] = args as [
        string,
        DispatchInput,
        AbortSignal | undefined,
        ToolUpdate | undefined,
        DispatchContext | undefined,
      ];
      const input = params;
      const ctx = rawContext;
      const tasks = normalizeTasks(input);
      if (tasks.length > options.config.maxSubagentSpawnsPerRun) {
        throw new Error(
          `Too many subagent spawns (${tasks.length}). Max per dispatch is ${options.config.maxSubagentSpawnsPerRun}.`,
        );
      }
      const registry = loadRegistry({
        root: options.root,
        includePiAgents: true,
        extraDirs: options.config.agentsDirs,
      });
      const slug = resolveSlug(options.root);
      const available = availableModels(ctx);
      const parent = parentSelection(ctx);
      const runs: RunRecord[] = tasks.map((task) => createRun({ agent: task.agent, task: task.prompt }));
      const results: DispatchResult[] = new Array(tasks.length);
      for (const run of runs) activeRuns.set(run.runId, run);

      let lastEmit = 0;
      const lastPersist = new Map<string, number>();
      const persist = (run: RunRecord, force = false) => {
        const now = Date.now();
        if (!force && now - (lastPersist.get(run.runId) ?? 0) < 2000) return;
        lastPersist.set(run.runId, now);
        writeRun(options.root, slug, run);
      };
      const emit = (force = false) => {
        const now = Date.now();
        if (!force && now - lastEmit < 150) return;
        lastEmit = now;
        onUpdate?.({
          content: [{ type: "text", text: summary(runs) }],
          details: { runs: runs.map((run) => ({ ...run })), results: [...results] },
        });
        refreshUi(ctx);
      };

      try {
        emit(true);

        await mapLimit(tasks, options.config.maxConcurrency, async (task, index) => {
        const run = runs[index];
        const agent = registry.byName.get(task.agent);
        if (!agent) {
          run.status = "failed";
          run.error = `Unknown agent "${task.agent}"`;
          run.endedAt = new Date().toISOString();
          persist(run, true);
          results[index] = { agent: task.agent, status: "error", error: run.error };
          activeRuns.delete(run.runId);
          emit(true);
          return results[index];
        }

        let selection;
        try {
          selection = resolveSelection({
            agent,
            config: options.config,
            dispatch: input,
            task,
            parent,
            available,
          });
        } catch (error) {
          run.status = "failed";
          run.error = (error as Error).message;
          run.endedAt = new Date().toISOString();
          persist(run, true);
          results[index] = { agent: task.agent, status: "error", error: run.error };
          activeRuns.delete(run.runId);
          emit(true);
          return results[index];
        }

        run.model = selection.model?.label;
        run.thinking = selection.thinking;
        run.status = "running";
        persist(run, true);
        emit(true);

        const result = await dispatchAgent({
          agent,
          prompt: task.prompt,
          cwd: options.root,
          command: options.config.rpcCommand,
          noMcp: false,
          slug,
          totalTimeoutMs: options.config.totalTimeoutMs,
          stallTimeoutMs: options.config.stallTimeoutMs,
          selection: {
            provider: selection.model?.provider,
            id: selection.model?.id,
            thinking: selection.thinking,
          },
          name: `forge-${agent.name}-${run.runId}`,
          signal,
          onSpawn: (pid, sessionDir) => {
            run.pid = pid;
            run.sessionDir = sessionDir;
            persist(run, true);
            emit(true);
          },
          onEvent: (event) => {
            applyRunEvent(run, event);
            persist(run);
            emit();
          },
        });

        const status = statusFromResult(result, Boolean(signal?.aborted));
        finishRun(options.root, slug, run, status, {
          error: result.error,
          usage: usageSummary(result.usage),
        });
        results[index] = result;
        activeRuns.delete(run.runId);
        emit(true);

        if (result.usage && selection.model) {
          pi.appendUsage?.({
            kind: "subagent",
            provider: selection.model.provider,
            model: selection.model.id,
            usage: {
              input: result.usage.input,
              output: result.usage.output,
              cacheRead: result.usage.cacheRead,
              cacheWrite: result.usage.cacheWrite,
              totalTokens: result.usage.total,
              cost: {
                input: 0,
                output: 0,
                cacheRead: 0,
                cacheWrite: 0,
                total: result.usage.cost,
              },
            },
            note: agent.name,
          });
        }
        return result;
      });

        return {
          content: [{ type: "text", text: JSON.stringify(results) }],
          details: { runs, results },
        };
      } finally {
        // Lifecycle is exception-safe: any throw (a failed run write, a
        // throwing host onUpdate, an abort...) must not leave a phantom run
        // count or a stale widget row behind. Drop every started run from the
        // map and settle the footer exactly once, on every exit path.
        for (const run of runs) activeRuns.delete(run.runId);
        refreshUi(ctx);
      }
    },
    renderCall: (
      args: DispatchInput,
      theme?: { fg?: (color: string, text: string) => string },
      context?: { expanded?: boolean },
    ) => {
      const tasks = args.parallel?.length ? args.parallel : [{ agent: args.agent ?? "…", prompt: args.prompt ?? "…" }];
      const heading = formatDispatchHeading(tasks);
      const lines = [
        theme?.fg?.("accent", heading) ?? heading,
        ...formatDispatchTasks(tasks, { expanded: Boolean(context?.expanded) }),
      ];
      return new Text(lines.join("\n"), 0, 0);
    },
      renderResult: (
      result: { details?: DispatchDetails; content?: Array<{ type: string; text?: string }> },
      renderOptions: { expanded?: boolean },
      _theme?: { fg?: (color: string, text: string) => string },
      _context?: { args?: DispatchInput },
    ) => {
      const details = result.details;
      if (!details || details.runs.length === 0) {
        return new Text(result.content?.find((item) => item.type === "text")?.text ?? "(no output)", 0, 0);
      }
      const expanded = Boolean(renderOptions.expanded);
      const lines: string[] = [];
      // No heading/task-line fallback here: Pi re-invokes renderCall with the
      // new `expanded` value on every Ctrl+O flip (tool-execution.js:235 →
      // setExpanded → updateDisplay), so the call block already carries the
      // heading and prompts. Duplicating them here printed every prompt twice.
      // Collapsed shows a single aggregate summary line only: the forge-runs
      // widget already carries the live per-run rows, so collapsed per-run
      // rows would print every agent twice on the same screen.
      if (expanded) {
        lines.push(...formatRunRows(details.runs, { expanded }));
        const usage = details.runs.reduce(
          (total, run) => total + (run.usage?.cost ?? 0),
          0,
        );
        if (usage > 0) lines.push(`total cost: $${usage.toFixed(4)}`);
      } else {
        lines.push(formatRunSummary(details.runs));
      }
      return new Text(lines.join("\n"), 0, 0);
    },
  });
}
