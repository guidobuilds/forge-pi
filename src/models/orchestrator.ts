import { loadRegistry } from "../agents/registry.js";
import type { ForgeConfig, ThinkingLevel } from "../config.js";
import type { ForgeCommandContext, ForgeExtensionApi } from "../extension.js";
import { resolveSelection, type EffectiveSelection, type ModelRef } from "./resolve.js";

/**
 * One host switch, truthfully reported: a rejection is converted into the same
 * first-class failure path as a `false` return (keep the current model, store
 * nothing, push a reason), so a stale auth state is never applied silently.
 */
async function trySetModel(
  pi: ForgeExtensionApi,
  provider: string | undefined,
  id: string,
  found: unknown,
  currentLabel: string,
): Promise<boolean> {
  try {
    return Boolean(await pi.setModel?.(found));
  } catch (error) {
    throw new Error(
      `Forge: could not switch to ${provider ? `${provider}/${id}` : id} (${(error as Error).message}). Keeping ${currentLabel}.`,
    );
  }
}

export interface OrchestratorApplyOptions {
  root: string;
  config: ForgeConfig;
}

export interface OrchestratorApplyResult {
  /** Bare model id / thinking level actually effective on the root session. */
  applied: { model?: string; thinking?: string };
  /** Human-readable failures; every failure is reported, never swallowed silently. */
  reasons: string[];
}

interface RegistryModel {
  provider?: string;
  id: string;
}

function currentModelLabel(ctx: ForgeCommandContext | undefined): string {
  const model = ctx?.model;
  return model ? `${model.provider}/${model.id}` : "(none)";
}

function toModelRef(model: { provider: string; id: string }): ModelRef {
  return { provider: model.provider, id: model.id, label: `${model.provider}/${model.id}` };
}

function availableModels(ctx: ForgeCommandContext | undefined): ModelRef[] {
  if (!ctx) return [];
  const scoped = ctx.scopedModels?.map((entry) => toModelRef(entry.model)) ?? [];
  if (scoped.length > 0) return scoped;
  return ctx.modelRegistry?.getAvailable?.().map(toModelRef) ?? [];
}

/**
 * Resolve the orchestrator selection (agents.forge) and apply it to the live
 * root session via pi.setModel / pi.setThinkingLevel. Every host call is
 * optional-chained so a missing method degrades to a reason, never a crash.
 */
export async function applyOrchestratorSelection(
  pi: ForgeExtensionApi,
  ctx: ForgeCommandContext | undefined,
  options: OrchestratorApplyOptions,
): Promise<OrchestratorApplyResult> {
  const applied: { model?: string; thinking?: string } = {};
  const reasons: string[] = [];

  const registry = loadRegistry({
    root: options.root,
    includePiAgents: true,
    extraDirs: options.config.agentsDirs,
  });
  const agent = registry.byName.get("forge");
  if (!agent) {
    return { applied, reasons: ["Forge: no \"forge\" agent found; keeping the current model."] };
  }

  const parent = {
    model: ctx?.model ? toModelRef(ctx.model) : undefined,
    thinkingLevel: ctx?.thinkingLevel as ThinkingLevel | undefined,
  };
  const available = availableModels(ctx);

  let selection: EffectiveSelection;
  try {
    selection = resolveSelection({ agent, config: options.config, parent, available });
  } catch (error) {
    return { applied, reasons: [`Forge: ${(error as Error).message}`] };
  }

  // Apply the model when it is not already the session model.
  if (selection.model) {
    const provider = selection.model.provider;
    const id = selection.model.id;
    const isCurrent = Boolean(ctx?.model && ctx.model.provider === provider && ctx.model.id === id);
    if (isCurrent) {
      applied.model = id;
    } else {
      const found = ctx?.modelRegistry?.find?.(provider, id) as RegistryModel | undefined;
      if (found) {
        let ok: boolean;
        let rejectReason: string | undefined;
        try {
          ok = await trySetModel(pi, provider, id, found, currentModelLabel(ctx));
        } catch (error) {
          ok = false;
          rejectReason = (error as Error).message;
        }
        if (rejectReason) {
          // The host threw (e.g. stale auth): a first-class failure like a
          // `false` return — keep the current model and report the cause.
          reasons.push(rejectReason);
        } else if (ok) {
          applied.model = id;
        } else {
          reasons.push(
            `Forge: no credentials for ${provider ? `${provider}/${id}` : id}. ` +
              `Keeping ${currentModelLabel(ctx)}. Configure the provider or choose another model.`,
          );
        }
      } else {
        reasons.push(
          `Forge: model "${selection.model.label}" is not available in this session. ` +
            `Keeping ${currentModelLabel(ctx)}. Run /forge:models or set agents.forge.model.`,
        );
      }
    }
  }

  // Apply thinking only when it differs from the live level, then read it back
  // so a clamp by the host is reported instead of silently downgraded.
  if (selection.thinking) {
    const requested = selection.thinking;
    const live = pi.getThinkingLevel?.();
    if (live !== requested) {
      pi.setThinkingLevel?.(requested);
    }
    const actual = pi.getThinkingLevel?.();
    if (actual === undefined) {
      reasons.push(
        `Forge: could not read back the thinking level after requesting "${requested}"; the session may not support it.`,
      );
    } else if (!applied.thinking) {
      applied.thinking = actual;
    }
    if (actual !== undefined && actual !== requested) {
      reasons.push(
        `Forge: ${selection.model?.label ?? "model"} cannot use thinking "${requested}"; using "${actual}".`,
      );
    }
  }

  return { applied, reasons };
}

/**
 * One-line effective orchestrator selection for listings (/forge:model, /forge:models-style rows).
 */
export function describeOrchestratorSelection(
  ctx: ForgeCommandContext | undefined,
  options: OrchestratorApplyOptions,
): string {
  const registry = loadRegistry({
    root: options.root,
    includePiAgents: true,
    extraDirs: options.config.agentsDirs,
  });
  const agent = registry.byName.get("forge");
  if (!agent) return "orchestrator  ERROR: no \"forge\" agent found";

  const parent = {
    model: ctx?.model ? toModelRef(ctx.model) : undefined,
    thinkingLevel: ctx?.thinkingLevel as ThinkingLevel | undefined,
  };
  const available = availableModels(ctx);
  try {
    const selection = resolveSelection({ agent, config: options.config, parent, available });
    return (
      `orchestrator  model: ${selection.model?.label ?? "(default)"} [${selection.sources.model}]  ` +
      `thinking: ${selection.thinking ?? "(default)"} [${selection.sources.thinking}]`
    );
  } catch (error) {
    return `orchestrator  ERROR: ${(error as Error).message}`;
  }
}
