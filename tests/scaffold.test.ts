import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import forgeExtension from "../extensions/forge.js";
import { loadConfig } from "../src/config.js";
import { tempProject } from "./helpers/temp-project.js";

test("extension registers a command and a session hook", () => {
  const commands: string[] = [];
  const hooks: string[] = [];
  const api = {
    registerCommand: (name: string) => commands.push(name),
    on: (event: string) => hooks.push(event),
    registerTool: () => undefined,
  };

  forgeExtension(api);

  assert.ok(commands.includes("forge"));
  assert.ok(hooks.includes("session_start"));
});

test("config loads project values over defaults", () => {
  const root = tempProject({
    ".forge/config.json": JSON.stringify({ autoActivate: true, maxConcurrency: 3 }),
  });

  const config = loadConfig(root, join(root, "missing-user.json"));

  assert.equal(config.autoActivate, true);
  assert.equal(config.maxConcurrency, 3);
  assert.equal(config.rpcCommand, "pi");
});

test("config rejects unknown keys with a typed message", () => {
  const root = tempProject({
    ".forge/config.json": JSON.stringify({ unknownKey: true }),
  });

  assert.throws(
    () => loadConfig(root, join(root, "missing-user.json")),
    /Unknown Forge config key "unknownKey"/,
  );
});

test("config loads per-agent models and effort profiles, merging user and project", () => {
  const root = tempProject();
  const user = join(root, "user.json");
  const project = join(root, ".forge", "config.json");
  writeFileSync(
    user,
    JSON.stringify({
      agents: { "forge-seeker": { model: "anthropic/claude-haiku-4-5", thinking: "low" } },
      effortProfiles: { low: { thinking: "minimal" } },
    }),
  );
  writeFileSync(
    project,
    JSON.stringify({
      agents: { "forge-worker": { model: "inherit", thinking: "high" } },
    }),
  );

  const config = loadConfig(root, user);
  assert.equal(config.agents["forge-seeker"]?.model, "anthropic/claude-haiku-4-5");
  assert.equal(config.agents["forge-worker"]?.thinking, "high");
  assert.equal(config.effortProfiles.low?.thinking, "minimal");
  assert.equal(config.effortProfiles.high?.thinking, "high");
});

test("config rejects an invalid thinking level and an unknown nested field", () => {
  const badThinking = tempProject({
    ".forge/config.json": JSON.stringify({
      agents: { "forge-worker": { thinking: "ultra" } },
    }),
  });
  assert.throws(
    () => loadConfig(badThinking, join(badThinking, "missing-user.json")),
    /agents\.forge-worker\.thinking/,
  );

  const badField = tempProject({
    ".forge/config.json": JSON.stringify({
      agents: { "forge-worker": { temperature: 1 } },
    }),
  });
  assert.throws(
    () => loadConfig(badField, join(badField, "missing-user.json")),
    /unknown agents\.forge-worker field "temperature"/,
  );
});
