import type { ForgeConfig, ThinkingSetting } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { isThinkingLevel, THINKING_LEVELS } from "../config.js";
import { applyOrchestratorSelection, describeOrchestratorSelection, type OrchestratorApplyResult } from "../models/orchestrator.js";
import {
  forgeStatusLabel,
  isForgeActive,
  setOrchestratorSelection,
  type OrchestratorSelection,
} from "../state/forge-session.js";

export interface ModelCommandOptions {
  root: string;
  config: ForgeConfig;
}

const USAGE =
  'Usage: /forge:model [provider/id] [thinking=off|minimal|low|medium|high|xhigh|max|inherit]';

function parseArgs(
  args: string,
): { model?: string; thinking?: ThinkingSetting } | { error: string } {
  const parsed: { model?: string; thinking?: ThinkingSetting } = {};
  for (const raw of args.trim().split(/\s+/).filter(Boolean)) {
    if (raw.startsWith("model=")) {
      const value = raw.slice("model=".length).trim();
      if (!value) return { error: USAGE };
      parsed.model = value;
      continue;
    }
    if (raw.startsWith("thinking=")) {
      const value = raw.slice("thinking=".length).trim();
      if (value !== "inherit" && !isThinkingLevel(value)) return { error: USAGE };
      parsed.thinking = value as ThinkingSetting;
      continue;
    }
    if (raw.includes("=")) {
      return { error: `Forge: unknown argument "${raw}". ${USAGE}` };
    }
    parsed.model = raw;
  }
  return parsed;
}

/**
 * /forge:model — inspect or change the orchestrator's model/thinking live.
 *
 * Without args it lists the effective orchestrator selection with sources and
 * the available models. With args it patches agents.forge on a shallow config
 * copy, applies the result to the live session and prints the exact JSON the
 * user can persist in ~/.forge/config.json or .forge/config.json by hand; this
 * command never writes config files itself.
 */
export function registerModelCommand(pi: ForgeExtensionApi, options: ModelCommandOptions): void {
  pi.registerCommand("forge:model", {
    description: "Show or change the orchestrator model and thinking level",
    handler: async (args, ctx) => {
      if (!args.trim()) {
        const parent = ctx?.model ? `${ctx.model.provider}/${ctx.model.id}` : "(none)";
        const parentThinking = ctx?.thinkingLevel ?? "(default)";
        const lines = [
          `Forge orchestrator model — ${options.root}`,
          `parent: ${parent} (${parentThinking})`,
          describeOrchestratorSelection(ctx, options),
          `available: ${ctx?.modelRegistry?.getAvailable?.().map((model) => `${model.provider}/${model.id}`).join(", ") || "none reported"}`,
          "",
          `change with /forge:model <provider/id> thinking=<level> (${THINKING_LEVELS.join("|")}|inherit)`,
        ];
        ctx?.ui?.notify?.(lines.join("\n"));
        return;
      }

      const parsed = parseArgs(args);
      if ("error" in parsed) {
        ctx?.ui?.notify?.(parsed.error);
        return;
      }

      const patched: ForgeConfig = {
        ...options.config,
        agents: {
          ...options.config.agents,
          forge: {
            ...options.config.agents.forge,
            ...(parsed.model !== undefined ? { model: parsed.model } : {}),
            ...(parsed.thinking !== undefined ? { thinking: parsed.thinking } : {}),
          },
        },
      };

      // A rejecting applyOrchestratorSelection (e.g. a stale-auth setModel
      // throw from the host) is a first-class failure, not a crash: keep the
      // current model, store nothing applied, and report the reason.
      let result: OrchestratorApplyResult;
      try {
        result = await applyOrchestratorSelection(pi, ctx, {
          root: options.root,
          config: patched,
        });
      } catch (error) {
        result = {
          applied: {},
          reasons: [
            `Forge: could not apply the orchestrator selection (${(error as Error).message}). ` +
              `Keeping ${ctx?.model ? `${ctx.model.provider}/${ctx.model.id}` : "the current model"}.`,
          ],
        };
      }

      const applied: OrchestratorSelection = {
        model: ctx?.model?.id,
        thinking: pi.getThinkingLevel?.() ?? ctx?.thinkingLevel,
      };
      if (result.applied.model !== undefined) applied.model = result.applied.model;
      if (result.applied.thinking !== undefined) applied.thinking = result.applied.thinking;
      setOrchestratorSelection(applied);
      if (isForgeActive()) {
        ctx?.ui?.setStatus?.("forge", forgeStatusLabel());
      }

      const lines: string[] = [];
      const parts: string[] = [];
      if (result.applied.model !== undefined) parts.push(`model ${result.applied.model}`);
      if (result.applied.thinking !== undefined) parts.push(`thinking ${result.applied.thinking}`);
      if (parts.length > 0) {
        lines.push(`Forge orchestrator: ${parts.join(", ")}.`);
        const forge = patched.agents.forge;
        const persist: Record<string, string> = {};
        if (forge.model !== undefined) persist.model = forge.model;
        if (forge.thinking !== undefined) persist.thinking = forge.thinking;
        lines.push(
          `persist (add to ~/.forge/config.json or .forge/config.json): ${JSON.stringify({ agents: { forge: persist } })}`,
        );
      }
      lines.push(...result.reasons);
      if (lines.length > 0) {
        ctx?.ui?.notify?.(lines.join("\n"));
      }
    },
  });
}
