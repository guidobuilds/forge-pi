import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { loadRegistry } from "../src/agents/registry.js";
import { tempProject } from "./helpers/temp-project.js";

const root = process.cwd();
const builtinDir = join(root, "agents");

function agentFile(name: string, fields: Record<string, string>, body = `# ${name}\n`) {
  return [
    "---",
    `name: ${name}`,
    ...Object.entries(fields).map(([key, value]) => `${key}: ${value}`),
    "---",
    "",
    body,
  ].join("\n");
}

test("loads the five built-in agents", () => {
  const registry = loadRegistry({ root, builtinDir, userDir: "/nonexistent", projectDir: "/nonexistent" });
  assert.deepEqual(
    registry.agents.map((agent) => agent.name),
    ["forge", "forge-adversary", "forge-planner", "forge-seeker", "forge-worker"],
  );
});

test("project wins over user and user wins over builtin for custom agents", () => {
  const dir = tempProject();
  const userDir = join(dir, "user");
  const projectDir = join(dir, "project");
  mkdirSync(userDir, { recursive: true });
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(userDir, "reviewer.md"), agentFile("reviewer", { description: "user" }));
  writeFileSync(join(projectDir, "reviewer.md"), agentFile("reviewer", { description: "project" }));

  const registry = loadRegistry({ root: dir, builtinDir, userDir, projectDir });
  assert.equal(registry.byName.get("reviewer")?.description, "project");
});

test("extends inherits and overrides fields", () => {
  const dir = tempProject();
  const userDir = join(dir, "user");
  mkdirSync(userDir, { recursive: true });
  writeFileSync(
    join(userDir, "worker-extra.md"),
    agentFile("worker-extra", {
      description: "extra worker",
      extends: "forge-worker",
      tools: "[read, grep]",
    }, ""),
  );

  const registry = loadRegistry({ root: dir, builtinDir, userDir, projectDir: "/nonexistent" });
  const agent = registry.byName.get("worker-extra");
  assert.ok(agent);
  assert.equal(agent.description, "extra worker");
  assert.deepEqual(agent.tools, ["read", "grep"]);
  assert.equal(agent.canDelegate, false);
  assert.match(agent.instructions, /Forge worker|Forge universal worker|forge-worker/i);
});

test("rejects a reserved name without extends", () => {
  const dir = tempProject();
  const projectDir = join(dir, "project");
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(projectDir, "forge-worker.md"), agentFile("forge-worker", { description: "bad" }));

  assert.throws(
    () => loadRegistry({ root: dir, builtinDir, userDir: "/nonexistent", projectDir }),
    /Reserved agent name "forge-worker".*extends/,
  );
});

test("rejects duplicate agent names within one scope", () => {
  const dir = tempProject();
  const projectDir = join(dir, "project");
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(projectDir, "a.md"), agentFile("duplicate", { description: "a" }));
  writeFileSync(join(projectDir, "b.md"), agentFile("duplicate", { description: "b" }));

  assert.throws(
    () => loadRegistry({ root: dir, builtinDir, userDir: "/nonexistent", projectDir }),
    /Duplicate agent "duplicate"/,
  );
});

test(".pi/agents is opt-in only", () => {
  const dir = tempProject();
  const piDir = join(dir, ".pi", "agents");
  mkdirSync(piDir, { recursive: true });
  writeFileSync(join(piDir, "pi-only.md"), agentFile("pi-only", { description: "pi" }));

  const disabled = loadRegistry({ root: dir, builtinDir, userDir: "/nonexistent", projectDir: "/nonexistent" });
  assert.equal(disabled.byName.has("pi-only"), false);

  const enabled = loadRegistry({
    root: dir,
    builtinDir,
    userDir: "/nonexistent",
    projectDir: "/nonexistent",
    includePiAgents: true,
  });
  assert.equal(enabled.byName.has("pi-only"), true);
});
