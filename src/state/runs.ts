import { randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { readJson, stateRoot, writeJson } from "./store.js";

export type RunStatus =
  | "pending"
  | "running"
  | "retrying"
  | "compacting"
  | "completed"
  | "failed"
  | "aborted"
  | "stalled"
  | "timeout"
  | "stale";

export interface RunUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
  cost: number;
}

export interface RunRecord {
  runId: string;
  slug: string;
  agent: string;
  task: string;
  status: RunStatus;
  pid?: number;
  startedAt: string;
  endedAt?: string;
  lastEventAt?: string;
  model?: string;
  thinking?: string;
  sessionDir?: string;
  turns: number;
  toolCalls: number;
  lastTool?: string;
  usage?: RunUsage;
  error?: string;
}

export function runsDir(root: string, slug: string): string {
  return join(stateRoot(root, slug), "runs");
}

function runPath(root: string, slug: string, runId: string): string {
  return join(runsDir(root, slug), `${runId}.json`);
}

function nowIso(): string {
  return new Date().toISOString();
}

function preview(text: string, limit = 160): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > limit ? `${oneLine.slice(0, limit - 1)}…` : oneLine;
}

export function newRunId(agent: string): string {
  const safeAgent = agent.replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "") || "agent";
  return `${Date.now().toString(36)}-${safeAgent}-${randomBytes(3).toString("hex")}`;
}

export function createRun(input: {
  agent: string;
  task: string;
  model?: string;
  thinking?: string;
}): RunRecord {
  return {
    runId: newRunId(input.agent),
    slug: "",
    agent: input.agent,
    task: preview(input.task),
    status: "pending",
    startedAt: nowIso(),
    lastEventAt: nowIso(),
    model: input.model,
    thinking: input.thinking,
    turns: 0,
    toolCalls: 0,
  };
}

export function writeRun(root: string, slug: string, run: RunRecord): void {
  run.slug = slug;
  writeJson(runPath(root, slug, run.runId), run);
}

export function finishRun(
  root: string,
  slug: string,
  run: RunRecord,
  status: RunStatus,
  options: { error?: string; usage?: RunUsage } = {},
): void {
  run.status = status;
  run.endedAt = nowIso();
  run.lastEventAt = run.endedAt;
  if (options.error) run.error = options.error;
  if (options.usage) run.usage = options.usage;
  writeRun(root, slug, run);
}

export function listRuns(root: string, slug: string): RunRecord[] {
  const dir = runsDir(root, slug);
  if (!existsSync(dir)) return [];
  const runs: RunRecord[] = [];
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".json")) continue;
    try {
      const run = readJson<RunRecord>(join(dir, entry));
      if (run && typeof run.runId === "string") runs.push(run);
    } catch {
      // A partially written or hand-edited run must not break status.
    }
  }
  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function captureUsage(run: RunRecord, message: Record<string, unknown>): void {
  if (message.role !== "assistant") return;
  if (typeof message.model === "string") {
    const provider = typeof message.provider === "string" ? message.provider : undefined;
    run.model = provider ? `${provider}/${message.model}` : message.model;
  }
  const usage = message.usage;
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) return;
  const raw = usage as Record<string, unknown>;
  const cost = raw.cost;
  const costTotal =
    cost && typeof cost === "object" && !Array.isArray(cost)
      ? number((cost as Record<string, unknown>).total)
      : number(cost);
  const input = number(raw.input);
  const output = number(raw.output);
  const cacheRead = number(raw.cacheRead);
  const cacheWrite = number(raw.cacheWrite);
  run.usage = {
    input,
    output,
    cacheRead,
    cacheWrite,
    total: number(raw.totalTokens) || input + output + cacheRead + cacheWrite,
    cost: costTotal,
  };
}

function toolLabel(name: unknown, args: unknown): string {
  const toolName = typeof name === "string" ? name : "tool";
  if (!args || typeof args !== "object" || Array.isArray(args)) return toolName;
  const record = args as Record<string, unknown>;
  const value =
    record.command ??
    record.path ??
    record.file_path ??
    record.pattern ??
    record.query ??
    record.url;
  if (typeof value !== "string" || value.length === 0) return toolName;
  const short = value.replace(/\s+/g, " ").trim();
  return `${toolName} ${short.length > 70 ? `${short.slice(0, 69)}…` : short}`;
}

export function applyRunEvent(run: RunRecord, event: Record<string, unknown>): void {
  run.lastEventAt = nowIso();
  switch (event.type) {
    case "agent_start":
      if (run.status === "pending") run.status = "running";
      break;
    case "turn_start":
      run.turns += 1;
      break;
    case "tool_execution_start":
      run.toolCalls += 1;
      run.lastTool = toolLabel(event.toolName, event.args);
      break;
    case "tool_execution_end":
      if (event.isError === true && run.lastTool) run.lastTool = `${run.lastTool} (error)`;
      break;
    case "message_end":
      if (event.message && typeof event.message === "object" && !Array.isArray(event.message)) {
        captureUsage(run, event.message as Record<string, unknown>);
      }
      break;
    case "auto_retry_start":
      run.status = "retrying";
      break;
    case "compaction_start":
      run.status = "compacting";
      break;
    case "extension_error":
      if (typeof event.error === "string") run.error = event.error;
      break;
    default:
      break;
  }
}

export function pidAlive(pid: number | undefined): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

const ACTIVE_STATUSES = new Set<RunStatus>(["pending", "running", "retrying", "compacting"]);

export function isActiveRun(run: RunRecord): boolean {
  return ACTIVE_STATUSES.has(run.status);
}

export function reconcileRuns(root: string, slug: string): RunRecord[] {
  const runs = listRuns(root, slug);
  const now = Date.now();
  for (const run of runs) {
    if (!isActiveRun(run)) continue;
    if (run.status === "pending" && run.pid === undefined) {
      const started = Date.parse(run.startedAt);
      if (Number.isFinite(started) && now - started > 60_000) {
        run.status = "stale";
        run.endedAt = nowIso();
        run.error = run.error ?? "The subagent never reported a process id";
        writeRun(root, slug, run);
      }
      continue;
    }
    if (!pidAlive(run.pid)) {
      run.status = "stale";
      run.endedAt = nowIso();
      run.error = run.error ?? "The subagent process is no longer running";
      writeRun(root, slug, run);
    }
  }
  return runs;
}

export function formatDuration(run: RunRecord): string {
  const start = Date.parse(run.startedAt);
  const end = run.endedAt ? Date.parse(run.endedAt) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "—";
  const seconds = Math.max(0, Math.round((end - start) / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function formatTokens(count: number): string {
  if (!count) return "0";
  if (count < 1000) return String(count);
  if (count < 10_000) return `${(count / 1000).toFixed(1)}k`;
  if (count < 1_000_000) return `${Math.round(count / 1000)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}

export function formatCost(cost: number): string {
  if (!cost) return "$0";
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  return `$${cost.toFixed(2)}`;
}

export function runIcon(run: RunRecord): string {
  switch (run.status) {
    case "completed":
      return "✓";
    case "failed":
    case "stalled":
    case "timeout":
    case "stale":
      return "✗";
    case "aborted":
      return "⊘";
    case "retrying":
    case "compacting":
    case "running":
    case "pending":
      return "⏳";
    default:
      return "·";
  }
}

export function formatRunLine(run: RunRecord, options: { expanded?: boolean } = {}): string {
  const usage = run.usage
    ? ` · ${formatTokens(run.usage.total)} tok · ${formatCost(run.usage.cost)}`
    : "";
  const model = run.model ? ` · ${run.model}` : "";
  const thinking = run.thinking ? `/${run.thinking}` : "";
  let line = `${runIcon(run)} ${run.agent}  ${run.status}  ${formatDuration(run)} · ${
    run.toolCalls
  } tool${run.toolCalls === 1 ? "" : "s"}${usage}${model}${thinking}`;
  if (!options.expanded) {
    if (run.lastTool) line += ` · ${run.lastTool}`;
    if (run.error && run.status !== "completed") line += ` · ${run.error.split("\n")[0]}`;
    return line;
  }
  const details = [line, `   task: ${run.task}`];
  if (run.lastTool) details.push(`   last: ${run.lastTool}`);
  if (run.sessionDir) details.push(`   session: ${run.sessionDir}`);
  if (run.pid) details.push(`   pid: ${run.pid}`);
  if (run.error) details.push(`   error: ${run.error}`);
  return details.join("\n");
}
