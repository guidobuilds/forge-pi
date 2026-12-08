import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import type { ForgeConfig, ThinkingLevel } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { resolveSelection, type ModelRef } from "../models/resolve.js";
import { readApproval } from "../state/approval.js";
import { reconcileRuns } from "../state/runs.js";
import { readPlan, resolveSlug } from "../state/store.js";
import { getOrchestratorSelection, isForgeActive } from "../state/forge-session.js";
import { toolResult } from "./result.js";

interface StatusContext {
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

function availableModels(ctx: StatusContext | undefined): ModelRef[] {
  if (!ctx) return [];
  const scoped = ctx.scopedModels?.map((entry) => toModelRef(entry.model)) ?? [];
  if (scoped.length > 0) return scoped;
  return ctx.modelRegistry?.getAvailable?.().map(toModelRef) ?? [];
}

export function registerStatusTool(
  pi: ForgeExtensionApi,
  options: { root: string; config: ForgeConfig },
): void {
  pi.registerTool({
    name: "forge_status",
    description:
      "Report Forge runtime status: active runs, effective agent models/thinking, approval and configuration.",
    parameters: Type.Object({}),
    execute: async (...args: unknown[]) => {
      const ctx = args[4] as StatusContext | undefined;
      const slug = resolveSlug(options.root);
      const registry = loadRegistry({
        root: options.root,
        includePiAgents: true,
        extraDirs: options.config.agentsDirs,
      });
      const available = availableModels(ctx);
      const parent = {
        model: ctx?.model ? toModelRef(ctx.model) : undefined,
        thinkingLevel: ctx?.thinkingLevel as ThinkingLevel | undefined,
      };

      const agents = registry.agents.map((agent) => {
        let effective: {
          model?: string;
          thinking?: string;
          sources?: { model: string; thinking: string };
          error?: string;
        };
        try {
          const selection = resolveSelection({
            agent,
            config: options.config,
            parent,
            available,
          });
          effective = {
            model: selection.model?.label,
            thinking: selection.thinking,
            sources: selection.sources,
          };
        } catch (error) {
          effective = { error: (error as Error).message };
        }
        return {
          name: agent.name,
          role: agent.role,
          scope: agent.scope,
          model: agent.model,
          thinking: agent.thinking,
          effective,
        };
      });

      return toolResult({
        active: isForgeActive(),
        orchestrator: (() => {
          const applied = getOrchestratorSelection();
          return {
            active: isForgeActive(),
            model: applied?.model ?? null,
            thinking: applied?.thinking ?? null,
          };
        })(),
        root: options.root,
        slug,
        agents: agents.length,
        agentNames: agents.map((agent) => agent.name),
        agentsDetail: agents,
        approval: readApproval(options.root, slug),
        plan: readPlan(options.root, slug) ? { slug, exists: true } : null,
        models: {
          parent: parent.model?.label ?? null,
          thinking: parent.thinkingLevel ?? null,
          available: available.map((model) => model.label),
        },
        runs: reconcileRuns(options.root, slug).slice(0, 25),
        config: {
          maxConcurrency: options.config.maxConcurrency,
          rpcCommand: options.config.rpcCommand,
          autoActivate: options.config.autoActivate,
          defaultModel: options.config.defaultModel ?? null,
          defaultThinking: options.config.defaultThinking ?? null,
          agents: options.config.agents,
          effortProfiles: options.config.effortProfiles,
        },
      });
    },
  });
}
