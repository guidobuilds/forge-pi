import type { AgentDefinition } from "../agents/schema.js";
import {
  isThinkingLevel,
  type EffortProfile,
  type ForgeConfig,
  type ThinkingLevel,
} from "../config.js";

export interface ModelRef {
  provider?: string;
  id: string;
  label: string;
}

export interface ParentSelection {
  model?: ModelRef;
  thinkingLevel?: ThinkingLevel;
}

export interface DispatchSelection {
  model?: string;
  thinking?: string;
  effort?: string;
}

export interface ResolveSelectionInput {
  agent: AgentDefinition;
  config: ForgeConfig;
  /** Top-level dispatch overrides. */
  dispatch?: DispatchSelection;
  /** Per-task overrides; they beat the top-level dispatch. */
  task?: DispatchSelection;
  parent?: ParentSelection;
  available?: ModelRef[];
}

export interface EffectiveSelection {
  model?: ModelRef;
  thinking?: ThinkingLevel;
  sources: {
    model: string;
    thinking: string;
  };
  warnings: string[];
}

function modelLabel(provider: string | undefined, id: string): string {
  return provider ? `${provider}/${id}` : id;
}

function suggestionList(available: ModelRef[], limit = 12): string {
  if (available.length === 0) return "none reported";
  const labels = available.slice(0, limit).map((model) => model.label);
  const suffix = available.length > limit ? `, … (+${available.length - limit})` : "";
  return `${labels.join(", ")}${suffix}`;
}

export function parseModelRef(value: string, available: ModelRef[] = []): ModelRef {
  const raw = value.trim();
  if (!raw) throw new Error("Model must not be empty");

  const slash = raw.indexOf("/");
  const provider = slash > 0 ? raw.slice(0, slash) : undefined;
  const id = slash > 0 ? raw.slice(slash + 1) : raw;
  const label = modelLabel(provider, id);

  if (available.length === 0) {
    return { provider, id, label };
  }

  const exact = available.find((model) =>
    provider ? model.provider === provider && model.id === id : model.id === id,
  );
  if (exact) {
    return { provider: exact.provider, id: exact.id, label: exact.label };
  }

  const needle = raw.toLowerCase();
  const candidates = available.filter((model) => {
    if (provider && model.provider !== provider) return false;
    return model.id.toLowerCase().includes(needle) || model.label.toLowerCase().includes(needle);
  });

  if (candidates.length === 1) {
    const candidate = candidates[0];
    return { provider: candidate.provider, id: candidate.id, label: candidate.label };
  }
  if (candidates.length > 1) {
    throw new Error(
      `Ambiguous model "${raw}". Matches: ${candidates
        .slice(0, 12)
        .map((model) => model.label)
        .join(", ")}`,
    );
  }

  throw new Error(`Unknown model "${raw}". Available: ${suggestionList(available)}`);
}

interface Layer {
  value?: string;
  source: string;
}

function firstLayer(layers: Layer[]): Layer | undefined {
  return layers.find((layer) => layer.value !== undefined && layer.value.trim().length > 0);
}

function defaultModel(config: ForgeConfig, parent: ParentSelection | undefined, available: ModelRef[]): {
  model?: ModelRef;
  source: string;
} {
  if (parent?.model) return { model: parent.model, source: "parent" };
  const configured = config.defaultModel?.trim();
  if (configured && configured !== "inherit") {
    return { model: parseModelRef(configured, available), source: "default" };
  }
  return { model: undefined, source: "unset" };
}

export function resolveSelection(input: ResolveSelectionInput): EffectiveSelection {
  const { agent, config, dispatch, task, parent } = input;
  const available = input.available ?? [];
  const agentConfig = config.agents[agent.name] ?? {};
  const profile: EffortProfile | undefined = dispatch?.effort
    ? config.effortProfiles[dispatch.effort]
    : undefined;
  const taskProfile: EffortProfile | undefined = task?.effort
    ? config.effortProfiles[task.effort]
    : undefined;
  const warnings: string[] = [];

  if (task?.effort && !taskProfile) {
    warnings.push(
      `No effortProfiles["${task.effort}"] configured; using the next available level for this task.`,
    );
  }
  if (!task?.effort && dispatch?.effort && !profile) {
    warnings.push(
      `No effortProfiles["${dispatch.effort}"] configured; using the agent default for thinking.`,
    );
  }

  const modelLayer = firstLayer([
    { value: task?.model, source: "task" },
    { value: taskProfile?.model, source: `task-effort:${task?.effort}` },
    { value: dispatch?.model, source: "dispatch" },
    { value: profile?.model, source: `effort:${dispatch?.effort}` },
    { value: agentConfig.model, source: "config" },
    { value: agent.model, source: "agent" },
  ]);

  let model: ModelRef | undefined;
  let modelSource = "unset";
  if (!modelLayer) {
    const fallback = defaultModel(config, parent, available);
    model = fallback.model;
    modelSource = fallback.source;
  } else if (modelLayer.value === "inherit") {
    const fallback = defaultModel(config, parent, available);
    model = fallback.model;
    modelSource = fallback.source;
  } else {
    model = parseModelRef(modelLayer.value ?? "", available);
    modelSource = modelLayer.source;
  }

  const thinkingLayer = firstLayer([
    { value: task?.thinking, source: "task" },
    { value: taskProfile?.thinking, source: `task-effort:${task?.effort}` },
    { value: dispatch?.thinking, source: "dispatch" },
    { value: profile?.thinking, source: `effort:${dispatch?.effort}` },
    { value: agentConfig.thinking, source: "config" },
    { value: agent.thinking, source: "agent" },
  ]);

  let thinking: ThinkingLevel | undefined;
  let thinkingSource = "unset";
  if (!thinkingLayer) {
    thinking = parent?.thinkingLevel ?? config.defaultThinking;
    thinkingSource = parent?.thinkingLevel ? "parent" : config.defaultThinking ? "default" : "unset";
  } else if (thinkingLayer.value === "inherit") {
    thinking = parent?.thinkingLevel ?? config.defaultThinking;
    thinkingSource = parent?.thinkingLevel ? "parent" : config.defaultThinking ? "default" : "unset";
  } else if (isThinkingLevel(thinkingLayer.value)) {
    thinking = thinkingLayer.value;
    thinkingSource = thinkingLayer.source;
  } else {
    throw new Error(
      `Invalid thinking level "${thinkingLayer.value}" from ${thinkingLayer.source}. ` +
        `Use inherit, off, minimal, low, medium, high, xhigh or max.`,
    );
  }

  return {
    model,
    thinking,
    sources: { model: modelSource, thinking: thinkingSource },
    warnings,
  };
}
