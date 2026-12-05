import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface RunnerAgent {
  name: string;
  instructions: string;
  tools: string[];
  excludeTools: string[];
  model?: string;
  thinking?: string;
}

export const DEFAULT_EXTENSION_PATH = fileURLToPath(new URL("../../extensions/forge.js", import.meta.url));

export interface SpawnOptions {
  agent: RunnerAgent;
  sessionDir?: string;
  noMcp?: boolean;
  extensionPath?: string;
  extraArgs?: string[];
}

export function buildChildArgs(options: SpawnOptions): string[] {
  const args = ["--mode", "rpc"];
  const { agent } = options;

  if (options.sessionDir) args.push("--session-dir", options.sessionDir);
  if (agent.tools.length > 0) args.push("--tools", agent.tools.join(","));
  if (agent.excludeTools.length > 0) args.push("--exclude-tools", agent.excludeTools.join(","));
  if (agent.model && agent.model !== "inherit") args.push("--model", agent.model);
  if (agent.thinking && agent.thinking !== "inherit") args.push("--thinking", agent.thinking);
  if (options.noMcp) args.push("--no-mcp");
  if (options.extensionPath) args.push("--extension", options.extensionPath);
  args.push("--append-system-prompt", agent.instructions);
  args.push(...(options.extraArgs ?? []));
  return args;
}

export function createSessionDir(agentName: string, cwd: string): string {
  const base = join(cwd, ".forge", "sessions");
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, `${agentName}-`));
}
