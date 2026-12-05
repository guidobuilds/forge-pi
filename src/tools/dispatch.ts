import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import type { AgentDefinition } from "../agents/schema.js";
import type { ForgeConfig } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { RpcClient } from "../runner/rpc-client.js";
import { buildChildArgs, createSessionDir, DEFAULT_EXTENSION_PATH } from "../runner/spawn.js";
import { resolveSlug } from "../state/store.js";

export interface DispatchResult {
  agent: string;
  status: "success" | "error";
  text?: string;
  error?: string;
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
}

export async function dispatchAgent(options: DispatchAgentOptions): Promise<DispatchResult> {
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
    }),
  ];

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

  try {
    const text = await rpc.prompt(options.prompt);
    return { agent: options.agent.name, status: "success", text };
  } catch (error) {
    return { agent: options.agent.name, status: "error", error: (error as Error).message };
  } finally {
    rpc.dispose();
  }
}

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

interface DispatchInput {
  agent: string;
  prompt: string;
  parallel?: Array<{ agent: string; prompt: string }>;
}

export function registerDispatchTool(
  pi: ForgeExtensionApi,
  options: { root: string; config: ForgeConfig },
): void {
  pi.registerTool({
    name: "forge_dispatch",
    description:
      "Dispatch a task to a Forge subagent (forge-worker, forge-planner, forge-seeker or forge-adversary). Use parallel only for independent work.",
    parameters: Type.Object({
      agent: Type.String(),
      prompt: Type.String(),
      parallel: Type.Optional(
        Type.Array(
          Type.Object({
            agent: Type.String(),
            prompt: Type.String(),
          }),
        ),
      ),
    }),
    execute: async (_id, params) => {
      const input = params as DispatchInput;
      const registry = loadRegistry({ root: options.root, includePiAgents: true });
      const tasks = input.parallel ?? [{ agent: input.agent, prompt: input.prompt }];

      return mapLimit(tasks, options.config.maxConcurrency, async (task) => {
        const agent = registry.byName.get(task.agent);
        if (!agent) {
          return { agent: task.agent, status: "error", error: `Unknown agent "${task.agent}"` } satisfies DispatchResult;
        }
        return dispatchAgent({
          agent,
          prompt: task.prompt,
          cwd: options.root,
          command: options.config.rpcCommand,
          noMcp: false,
          slug: resolveSlug(options.root),
          totalTimeoutMs: options.config.totalTimeoutMs,
          stallTimeoutMs: options.config.stallTimeoutMs,
        });
      });
    },
  });
}
