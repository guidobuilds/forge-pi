import assert from "node:assert/strict";
import test from "node:test";

import type { AgentDefinition } from "../src/agents/schema.js";
import { defaultConfig, type ForgeConfig } from "../src/config.js";
import { resolveSelection, type ModelRef } from "../src/models/resolve.js";

function agent(overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    name: "forge-worker",
    description: "test",
    role: "worker",
    tools: ["read"],
    excludeTools: [],
    model: "inherit",
    thinking: "inherit",
    canDelegate: false,
    outputContract: "forge-worker-contract",
    instructions: "test",
    filePath: "test",
    scope: "builtin",
    ...overrides,
  };
}

const available: ModelRef[] = [
  { provider: "anthropic", id: "claude-sonnet-4-5", label: "anthropic/claude-sonnet-4-5" },
  { provider: "anthropic", id: "claude-haiku-4-5", label: "anthropic/claude-haiku-4-5" },
  { provider: "openai", id: "gpt-5.6", label: "openai/gpt-5.6" },
];

function config(overrides: Partial<ForgeConfig> = {}): ForgeConfig {
  return { ...defaultConfig(), ...overrides };
}

test("inherit follows the parent model and thinking", () => {
  const selection = resolveSelection({
    agent: agent(),
    config: config(),
    parent: {
      model: { provider: "anthropic", id: "claude-sonnet-4-5", label: "anthropic/claude-sonnet-4-5" },
      thinkingLevel: "high",
    },
    available,
  });

  assert.equal(selection.model?.label, "anthropic/claude-sonnet-4-5");
  assert.equal(selection.thinking, "high");
  assert.equal(selection.sources.model, "parent");
  assert.equal(selection.sources.thinking, "parent");
});

test("an explicit dispatch model overrides the agent and the effort profile", () => {
  const selection = resolveSelection({
    agent: agent({ thinking: "low" }),
    config: config({
      effortProfiles: { high: { model: "anthropic/claude-haiku-4-5", thinking: "high" } },
    }),
    dispatch: { effort: "high", model: "openai/gpt-5.6", thinking: "max" },
    parent: { thinkingLevel: "medium" },
    available,
  });

  assert.equal(selection.model?.label, "openai/gpt-5.6");
  assert.equal(selection.thinking, "max");
  assert.equal(selection.sources.model, "dispatch");
  assert.equal(selection.sources.thinking, "dispatch");
});

test("the effort profile wins over the agent default", () => {
  const selection = resolveSelection({
    agent: agent({ thinking: "low" }),
    config: config({
      effortProfiles: { high: { model: "anthropic/claude-haiku-4-5", thinking: "high" } },
    }),
    dispatch: { effort: "high" },
    available,
  });

  assert.equal(selection.model?.label, "anthropic/claude-haiku-4-5");
  assert.equal(selection.thinking, "high");
  assert.equal(selection.sources.model, "effort:high");
  assert.equal(selection.sources.thinking, "effort:high");
});

test("config agents override the frontmatter and inherit still reaches the parent", () => {
  const selection = resolveSelection({
    agent: agent({ model: "openai/gpt-5.6", thinking: "low" }),
    config: config({
      agents: { "forge-worker": { model: "inherit", thinking: "medium" } },
    }),
    parent: {
      model: { provider: "anthropic", id: "claude-sonnet-4-5", label: "anthropic/claude-sonnet-4-5" },
      thinkingLevel: "xhigh",
    },
    available,
  });

  assert.equal(selection.model?.label, "anthropic/claude-sonnet-4-5");
  assert.equal(selection.thinking, "medium");
  assert.equal(selection.sources.model, "parent");
  assert.equal(selection.sources.thinking, "config");
});

test("a bare model id resolves against the available models", () => {
  const selection = resolveSelection({
    agent: agent({ model: "haiku-4-5" }),
    config: config(),
    available,
  });

  assert.equal(selection.model?.label, "anthropic/claude-haiku-4-5");
  assert.equal(selection.model?.provider, "anthropic");
});

test("an unknown model fails with the available list", () => {
  assert.throws(
    () =>
      resolveSelection({
        agent: agent({ model: "does-not-exist" }),
        config: config(),
        available,
      }),
    /Unknown model "does-not-exist".*anthropic\/claude-sonnet-4-5/,
  );
});

test("an invalid thinking level fails with a clear message", () => {
  assert.throws(
    () =>
      resolveSelection({
        agent: agent({ thinking: "ultra" }),
        config: config(),
      }),
    /Invalid thinking level "ultra"/,
  );
});

test("a task effort profile beats the top-level dispatch model", () => {
  const selection = resolveSelection({
    agent: agent(),
    config: config({
      effortProfiles: { high: { model: "anthropic/claude-haiku-4-5", thinking: "high" } },
    }),
    dispatch: { model: "openai/gpt-5.6", thinking: "low" },
    task: { effort: "high" },
    available,
  });

  assert.equal(selection.model?.label, "anthropic/claude-haiku-4-5");
  assert.equal(selection.thinking, "high");
  assert.equal(selection.sources.model, "task-effort:high");
  assert.equal(selection.sources.thinking, "task-effort:high");
});

test("defaultModel is used when neither the parent nor the agent sets one", () => {
  const selection = resolveSelection({
    agent: agent({ model: "inherit" }),
    config: config({ defaultModel: "openai/gpt-5.6", defaultThinking: "low" }),
    available,
  });

  assert.equal(selection.model?.label, "openai/gpt-5.6");
  assert.equal(selection.thinking, "low");
  assert.equal(selection.sources.model, "default");
  assert.equal(selection.sources.thinking, "default");
});
