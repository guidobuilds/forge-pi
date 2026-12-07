import assert from "node:assert/strict";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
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
