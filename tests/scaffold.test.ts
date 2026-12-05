import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
