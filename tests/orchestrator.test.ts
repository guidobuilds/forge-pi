import assert from "node:assert/strict";
import test from "node:test";

import { defaultConfig, type ForgeConfig, type ThinkingSetting } from "../src/config.js";
import { activateForge } from "../src/commands/activate.js";
import { applyOrchestratorSelection } from "../src/models/orchestrator.js";
import { resetForgeSession } from "../src/state/forge-session.js";
import { tempProject } from "./helpers/temp-project.js";

interface FakePiOptions {
  modelOk?: boolean;
  modelThrows?: string;
  thinkingLevel?: string;
  clampTo?: string;
}

function fakePi(options: FakePiOptions = {}) {
  const setModelCalls: unknown[] = [];
  const setThinkingCalls: string[] = [];
  let thinking = options.thinkingLevel ?? "high";
  return {
    registerCommand: () => undefined,
    on: () => undefined,
    registerTool: () => undefined,
    setModelCalls,
    setThinkingCalls,
    setModel: async (model: unknown) => {
      setModelCalls.push(model);
      if (options.modelThrows) throw new Error(options.modelThrows);
      return options.modelOk ?? true;
    },
    getThinkingLevel: () => thinking,
    setThinkingLevel: (level: string) => {
      setThinkingCalls.push(level);
      // Simulate a host clamp: the requested level may exceed capability.
      thinking = options.clampTo && options.clampTo !== level
        ? options.clampTo
        : level;
    },
  };
}

function configWith(patch: Record<string, unknown>) {
  return {
    ...defaultConfig(),
    agents: { ...defaultConfig().agents, forge: patch },
  };
}

function ctxWith(overrides: Record<string, unknown> = {}) {
  return {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    modelRegistry: {
      getAvailable: () => [
        { provider: "anthropic", id: "claude-sonnet-4-5" },
        { provider: "anthropic", id: "claude-haiku-4-5" },
      ],
      find: (provider: string | undefined, id: string) =>
        provider === "anthropic" && (id === "claude-sonnet-4-5" || id === "claude-haiku-4-5")
          ? { provider, id }
          : undefined,
    },
    ...overrides,
  };
}

test("applies the configured orchestrator model and thinking to the live session", async () => {
  const root = tempProject();
  const config = configWith({ model: "anthropic/claude-haiku-4-5", thinking: "low" });
  const pi = fakePi({ thinkingLevel: "high" });

  const result = await applyOrchestratorSelection(pi, ctxWith(), { root, config });

  assert.deepEqual(pi.setModelCalls, [{ provider: "anthropic", id: "claude-haiku-4-5" }]);
  assert.deepEqual(pi.setThinkingCalls, ["low"]);
  assert.deepEqual(result.applied, { model: "claude-haiku-4-5", thinking: "low" });
  assert.deepEqual(result.reasons, []);
});

test("inherit resolves to the parent session without redundant host calls", async () => {
  const root = tempProject();
  const config = configWith({});
  const pi = fakePi({ thinkingLevel: "high" });

  const result = await applyOrchestratorSelection(pi, ctxWith(), { root, config });

  assert.deepEqual(pi.setModelCalls, []);
  assert.deepEqual(pi.setThinkingCalls, []);
  assert.deepEqual(result.applied, { model: "claude-sonnet-4-5", thinking: "high" });
  assert.deepEqual(result.reasons, []);
});

test("setModel refusing the switch keeps the current model with a credentials message", async () => {
  const root = tempProject();
  const config = configWith({ model: "anthropic/claude-haiku-4-5", thinking: "inherit" });
  const pi = fakePi({ modelOk: false, thinkingLevel: "high" });

  const result = await applyOrchestratorSelection(pi, ctxWith(), { root, config });

  assert.deepEqual(pi.setModelCalls.length, 1);
  assert.equal(result.applied.model, undefined);
  assert.match(
    result.reasons.join(" "),
    /no credentials for anthropic\/claude-haiku-4-5\. Keeping anthropic\/claude-sonnet-4-5\./,
  );
});

test("a rejecting setModel is a first-class failure: reason, no applied model, thinking still applied", async () => {
  const root = tempProject();
  const config = configWith({ model: "anthropic/claude-haiku-4-5", thinking: "low" });
  const pi = fakePi({
    modelThrows: "No API key for anthropic/claude-haiku-4-5",
    thinkingLevel: "high",
  });

  const result = await applyOrchestratorSelection(pi, ctxWith(), { root, config });

  assert.deepEqual(pi.setModelCalls.length, 1);
  assert.equal(result.applied.model, undefined);
  assert.equal(result.applied.thinking, "low");
  assert.match(
    result.reasons.join(" "),
    /could not switch to anthropic\/claude-haiku-4-5 \(No API key for anthropic\/claude-haiku-4-5\)\. Keeping anthropic\/claude-sonnet-4-5\./,
  );
});

test("a rejecting setModel still activates without throwing and keeps the footer honest", async () => {
  resetForgeSession();
  const notifications: string[] = [];
  const statuses: Array<string | undefined> = [];
  let modelSwitches = 0;
  const api = {
    setActiveTools: () => undefined,
    registerCommand: () => undefined,
    on: () => undefined,
    registerTool: () => undefined,
    setModel: async () => {
      modelSwitches += 1;
      throw new Error("No API key for anthropic/claude-haiku-4-5");
    },
    getThinkingLevel: () => "high",
    setThinkingLevel: () => undefined,
  };
  const config: ForgeConfig = {
    ...defaultConfig(),
    agents: {
      forge: {
        model: "anthropic/claude-haiku-4-5",
        thinking: "inherit" as ThinkingSetting,
      },
    },
  };

  await assert.doesNotReject(
    activateForge(
      api,
      {
        model: { provider: "anthropic", id: "claude-sonnet-4-5" },
        thinkingLevel: "high",
        modelRegistry: {
          getAvailable: () => [
            { provider: "anthropic", id: "claude-sonnet-4-5" },
            { provider: "anthropic", id: "claude-haiku-4-5" },
          ],
          find: (provider: string | undefined, id: string) => ({ provider, id }),
        },
        ui: {
          notify: (message: string) => notifications.push(message),
          setStatus: (_key: string, value: string | undefined) => statuses.push(value),
        },
      },
      { root: process.cwd(), config },
    ),
  );

  assert.equal(modelSwitches, 1);
  // The failure was reported, not swallowed silently.
  assert.match(
    notifications.join("\n"),
    /Forge: could not switch to anthropic\/claude-haiku-4-5 \(No API key[^)]*\)\. Keeping anthropic\/claude-sonnet-4-5\./,
  );
  // The status refresh still ran: the footer carries the kept model label.
  assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/high");
  resetForgeSession();
});

test("a model outside the registry applies nothing and says so", async () => {
  const root = tempProject();
  const config = configWith({ model: "openai/gpt-9", thinking: "inherit" });
  const pi = fakePi({ thinkingLevel: "high" });
  // No available list: resolution succeeds, but the model is missing from the
  // registry, so nothing is applied and the reason is reported.
  const ctx = ctxWith({ modelRegistry: { find: () => undefined } });

  const result = await applyOrchestratorSelection(pi, ctx, { root, config });

  assert.deepEqual(pi.setModelCalls, []);
  assert.deepEqual(result.applied, { thinking: "high" });
  assert.match(result.reasons.join(" "), /model "openai\/gpt-9" is not available in this session/);
});

test("a clamped thinking level is read back and reported", async () => {
  const root = tempProject();
  const config = configWith({ model: "inherit", thinking: "max" });
  const pi = fakePi({ thinkingLevel: "high", clampTo: "high" });

  const result = await applyOrchestratorSelection(pi, ctxWith(), { root, config });

  assert.deepEqual(pi.setThinkingCalls, ["max"]);
  assert.equal(result.applied.thinking, "high");
  assert.match(
    result.reasons.join(" "),
    /cannot use thinking "max"; using "high"/,
  );
});
