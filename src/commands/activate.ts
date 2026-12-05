import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_BUILTIN_AGENTS_DIR } from "../agents/builtins.js";
import type { ForgeCommandContext, ForgeExtensionApi } from "../extension.js";

export const ORCHESTRATOR_TOOLS = [
  "forge_dispatch",
  "forge_status",
  "forge_use",
  "forge_approve",
  "forge_ask_user",
  "forge_list_agents",
  "forge_doctor",
];

let active = false;

export function isForgeActive(): boolean {
  return active;
}

export function activateForge(pi: ForgeExtensionApi, ctx?: ForgeCommandContext): void {
  active = true;
  pi.setActiveTools?.(ORCHESTRATOR_TOOLS);
  ctx?.ui?.notify?.("Forge activated: the root can only route, inspect status and ask questions.");
}

export function registerActivateCommand(pi: ForgeExtensionApi): void {
  pi.registerCommand("forge", {
    description: "Activate Forge orchestration for the current session",
    handler: async (_args, ctx) => activateForge(pi, ctx),
  });
}

export function registerOrchestratorPrompt(
  pi: ForgeExtensionApi,
  builtinAgentsDir: string = DEFAULT_BUILTIN_AGENTS_DIR,
): void {
  pi.on("before_agent_start", async () => {
    if (!active) return undefined;
    return {
      systemPrompt: readFileSync(join(builtinAgentsDir, "forge.md"), "utf8"),
    };
  });
}
