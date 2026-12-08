import assert from "node:assert/strict";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { registerModelCommand } from "../src/commands/model.js";
import { registerModelsCommand } from "../src/commands/models.js";
import { registerRunsCommand } from "../src/commands/runs.js";
import { createRun, writeRun } from "../src/state/runs.js";
import { tempProject } from "./helpers/temp-project.js";

function captureCommands() {
  const commands = new Map<string, { handler: (args: string, ctx: any) => Promise<void> | void }>();
  return {
    commands,
    pi: {
      registerCommand: (
        name: string,
        options: { handler: (args: string, ctx: any) => Promise<void> | void },
      ) => commands.set(name, options),
    } as never,
  };
}

test("forge:runs lists active and recent runs", async () => {
  const root = tempProject();
  const run = createRun({ agent: "forge-worker", task: "build" });
  run.status = "completed";
  writeRun(root, "default", run);

  const { commands, pi } = captureCommands();
  registerRunsCommand(pi, root);
  const command = commands.get("forge:runs");
  assert.ok(command);
  let message = "";
  await command.handler("", { ui: { notify: (text: string) => (message = text) } });

  assert.match(message, /Forge runs — default/);
  assert.match(message, /forge-worker/);
});

test("forge:models shows the parent and each effective agent model", async () => {
  const root = tempProject();
  const { commands, pi } = captureCommands();
  registerModelsCommand(pi, root, defaultConfig());
  const command = commands.get("forge:models");
  assert.ok(command);
  let message = "";
  await command.handler("", {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    ui: { notify: (text: string) => (message = text) },
  });

  assert.match(message, /parent: anthropic\/claude-sonnet-4-5 \(high\)/);
  assert.match(message, /forge-worker/);
  assert.match(message, /thinking: inherit|thinking: medium/);
});

test("forge:model lists the effective orchestrator selection and available models", async () => {
  const root = tempProject();
  const { commands, pi } = captureCommands();
  registerModelCommand(pi, { root, config: defaultConfig() });
  const command = commands.get("forge:model");
  assert.ok(command);
  let message = "";
  await command.handler("", {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    modelRegistry: {
      getAvailable: () => [
        { provider: "anthropic", id: "claude-sonnet-4-5" },
        { provider: "anthropic", id: "claude-haiku-4-5" },
      ],
    },
    ui: { notify: (text: string) => (message = text) },
  });

  assert.match(message, /orchestrator  model: anthropic\/claude-sonnet-4-5 \[parent\]/);
  assert.match(message, /thinking: high \[agent\]/);
  assert.match(message, /available: anthropic\/claude-sonnet-4-5, anthropic\/claude-haiku-4-5/);
  assert.match(message, /change with \/forge:model/);
});

test("forge:model applies a selection live and names the config snippet to persist", async () => {
  const root = tempProject();
  const commands = new Map<string, { handler: (args: string, ctx: any) => Promise<void> | void }>();
  const setModelCalls: unknown[] = [];
  const setThinkingCalls: string[] = [];
  let thinking = "high";
  const piWithModel = {
    registerCommand: (
      name: string,
      options: { handler: (args: string, ctx: any) => Promise<void> | void },
    ) => {
      commands.set(name, options);
    },
    setModel: async (model: unknown) => {
      setModelCalls.push(model);
      return true;
    },
    getThinkingLevel: () => thinking,
    setThinkingLevel: (level: string) => {
      setThinkingCalls.push(level);
      thinking = level;
    },
  } as never;
  registerModelCommand(piWithModel, { root, config: defaultConfig() });
  const command = commands.get("forge:model");
  assert.ok(command);
  let message = "";
  await command.handler("anthropic/claude-haiku-4-5 thinking=low", {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    modelRegistry: {
      getAvailable: () => [
        { provider: "anthropic", id: "claude-sonnet-4-5" },
        { provider: "anthropic", id: "claude-haiku-4-5" },
      ],
      find: (provider: string | undefined, id: string) => ({ provider, id }),
    },
    ui: { notify: (text: string) => (message = text) },
  });

  assert.deepEqual(setModelCalls, [{ provider: "anthropic", id: "claude-haiku-4-5" }]);
  assert.deepEqual(setThinkingCalls, ["low"]);
  assert.match(message, /model claude-haiku-4-5, thinking low/);
  assert.match(
    message,
    /persist \(add to ~\/\.forge\/config\.json or \.forge\/config\.json\): \{"agents":\{"forge":\{"model":"anthropic\/claude-haiku-4-5","thinking":"low"\}\}\}/,
  );
  assert.match(message, /\.forge\/config\.json/);
});

test("forge:model rejects an invalid thinking level without touching the session", async () => {
  const root = tempProject();
  const commands = new Map<string, { handler: (args: string, ctx: any) => Promise<void> | void }>();
  const setThinkingCalls: string[] = [];
  const piWithThinking = {
    registerCommand: (
      name: string,
      options: { handler: (args: string, ctx: any) => Promise<void> | void },
    ) => {
      commands.set(name, options);
    },
    setModel: async () => true,
    getThinkingLevel: () => "high",
    setThinkingLevel: (level: string) => {
      setThinkingCalls.push(level);
    },
  } as never;
  registerModelCommand(piWithThinking, { root, config: defaultConfig() });
  const command = commands.get("forge:model");
  assert.ok(command);
  let message = "";
  await command.handler("anthropic/claude-haiku-4-5 thinking=bogus", {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    ui: { notify: (text: string) => (message = text) },
  });

  assert.match(message, /Usage: \/forge:model/);
  assert.deepEqual(setThinkingCalls, []);
});

test("forge:model rejects unknown arguments", async () => {
  const root = tempProject();
  const { commands, pi } = captureCommands();
  registerModelCommand(pi, { root, config: defaultConfig() });
  const command = commands.get("forge:model");
  assert.ok(command);
  let message = "";
  await command.handler("name=foo", {
    ui: { notify: (text: string) => (message = text) },
  });

  assert.match(message, /unknown argument "name=foo"/);
});

test("forge:model survives a rejecting setModel without throwing and reports the reason", async () => {
  const root = tempProject();
  const commands = new Map<string, { handler: (args: string, ctx: any) => Promise<void> | void }>();
  const statuses: Array<string | undefined> = [];
  const piWithReject = {
    registerCommand: (
      name: string,
      options: { handler: (args: string, ctx: any) => Promise<void> | void },
    ) => {
      commands.set(name, options);
    },
    setModel: async () => {
      // Host semantics: a stale auth state REJECTS instead of returning false.
      throw new Error("No API key for anthropic/claude-haiku-4-5");
    },
    getThinkingLevel: () => "high",
    setThinkingLevel: () => undefined,
  } as never;
  registerModelCommand(piWithReject, { root, config: defaultConfig() });
  const command = commands.get("forge:model");
  assert.ok(command);
  let message = "";
  // Activation must not throw: the rejection becomes a first-class failure.
  await assert.doesNotReject(async () => {
    await command.handler("anthropic/claude-haiku-4-5", {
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
        notify: (text: string) => (message = text),
        setStatus: (_key: string, value: string | undefined) => statuses.push(value),
      },
    });
  });

  assert.match(
    message,
    /could not switch to anthropic\/claude-haiku-4-5 \(No API key for anthropic\/claude-haiku-4-5\)\. Keeping anthropic\/claude-sonnet-4-5\./,
  );
  // Nothing was applied: the model is unchanged and nothing names the switch.
  assert.doesNotMatch(message, /model claude-haiku-4-5\./);
});
