import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_BUILTIN_AGENTS_DIR } from "../agents/builtins.js";
import type { ForgeConfig, ThinkingLevel } from "../config.js";
import type { ForgeCommandContext, ForgeExtensionApi } from "../extension.js";
import { applyOrchestratorSelection } from "../models/orchestrator.js";
import {
  forgeStatusLabel,
  markForgeActive,
  isForgeActive,
  setOrchestratorSelection,
  type OrchestratorSelection,
} from "../state/forge-session.js";

export const ORCHESTRATOR_TOOLS = [
  "forge_dispatch",
  "forge_status",
  "forge_use",
  "forge_approve",
  "forge_ask_user",
  "forge_list_agents",
  "forge_doctor",
];

export { isForgeActive };

export interface ActivateOptions {
  root: string;
  config: ForgeConfig;
}

/**
 * Activate Forge for the root session.
 *
 * Synchronously marks the session active, restricts the root to the
 * orchestrator tools and pushes the "forge" footer status. When options carry
 * the project root/config, the orchestrator selection (agents.forge) is also
 * applied to the live session and the applied values (or the failure reason)
 * are reported; the status label is refreshed accordingly.
 */
export async function activateForge(
  pi: ForgeExtensionApi,
  ctx?: ForgeCommandContext,
  options?: ActivateOptions,
): Promise<void> {
  markForgeActive();
  pi.setActiveTools?.(ORCHESTRATOR_TOOLS);
  ctx?.ui?.setStatus?.("forge", forgeStatusLabel());
  ctx?.ui?.notify?.("Forge activated: the root can only route, inspect status and ask questions.");

  if (!options) return;

  const result = await applyOrchestratorSelection(pi, ctx, options);
  const refinement: OrchestratorSelection = {
    model: ctx?.model?.id,
    thinking: pi.getThinkingLevel?.() ?? (ctx?.thinkingLevel as ThinkingLevel | undefined),
  };
  if (result.applied.model !== undefined) refinement.model = result.applied.model;
  if (result.applied.thinking !== undefined) refinement.thinking = result.applied.thinking;
  setOrchestratorSelection(refinement);
  ctx?.ui?.setStatus?.("forge", forgeStatusLabel());

  const lines: string[] = [];
  if (result.applied.model !== undefined || result.applied.thinking !== undefined) {
    const parts: string[] = [];
    if (result.applied.model !== undefined) parts.push(`model ${result.applied.model}`);
    if (result.applied.thinking !== undefined) parts.push(`thinking ${result.applied.thinking}`);
    lines.push(`Forge orchestrator: ${parts.join(", ")}.`);
  }
  lines.push(...result.reasons);
  if (lines.length > 0) {
    ctx?.ui?.notify?.(lines.join("\n"));
  }
}

export function registerActivateCommand(pi: ForgeExtensionApi, options?: ActivateOptions): void {
  pi.registerCommand("forge", {
    description: "Activate Forge orchestration for the current session",
    handler: async (_args, ctx) => activateForge(pi, ctx, options),
  });
}

export function registerOrchestratorPrompt(
  pi: ForgeExtensionApi,
  builtinAgentsDir: string = DEFAULT_BUILTIN_AGENTS_DIR,
): void {
  pi.on("before_agent_start", async () => {
    if (!isForgeActive()) return undefined;
    return {
      systemPrompt: readFileSync(join(builtinAgentsDir, "forge.md"), "utf8"),
    };
  });
}
