import { loadRegistry } from "../agents/registry.js";
import type { ForgeConfig, ThinkingLevel } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { resolveSelection, type ModelRef } from "../models/resolve.js";

interface ModelsContext {
  model?: { provider: string; id: string };
  thinkingLevel?: string;
  modelRegistry?: {
    getAvailable?: () => Array<{ provider: string; id: string }>;
  };
  scopedModels?: Array<{ model: { provider: string; id: string } }>;
}

function toModelRef(model: { provider: string; id: string }): ModelRef {
  return { provider: model.provider, id: model.id, label: `${model.provider}/${model.id}` };
}

function availableModels(ctx: ModelsContext | undefined): ModelRef[] {
  if (!ctx) return [];
  const scoped = ctx.scopedModels?.map((entry) => toModelRef(entry.model)) ?? [];
  if (scoped.length > 0) return scoped;
  return ctx.modelRegistry?.getAvailable?.().map(toModelRef) ?? [];
}

export function registerModelsCommand(
  pi: ForgeExtensionApi,
  root: string = process.cwd(),
  config: ForgeConfig,
): void {
  pi.registerCommand("forge:models", {
    description: "Show the effective model and thinking level for each Forge agent",
    handler: async (_args, ctx) => {
      const statusCtx = ctx as unknown as ModelsContext;
      const registry = loadRegistry({ root, includePiAgents: true, extraDirs: config.agentsDirs });
      const available = availableModels(statusCtx);
      const parent = {
        model: statusCtx.model ? toModelRef(statusCtx.model) : undefined,
        thinkingLevel: statusCtx.thinkingLevel as ThinkingLevel | undefined,
      };
      const lines = [
        `Forge models — ${root}`,
        `parent: ${parent.model?.label ?? "(none)"}${parent.thinkingLevel ? ` (${parent.thinkingLevel})` : ""}`,
        "",
      ];
      for (const agent of registry.agents) {
        try {
          const selection = resolveSelection({ agent, config, parent, available });
          lines.push(
            `${agent.name}  model: ${selection.model?.label ?? "(default)"} [${selection.sources.model}]  thinking: ${
              selection.thinking ?? "(default)"
            } [${selection.sources.thinking}]`,
          );
        } catch (error) {
          lines.push(`${agent.name}  ERROR: ${(error as Error).message}`);
        }
      }
      ctx.ui?.notify?.(lines.join("\n"));
    },
  });
}
