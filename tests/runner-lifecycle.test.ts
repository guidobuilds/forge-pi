import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { loadRegistry } from "../src/agents/registry.js";
import { buildChildArgs } from "../src/runner/spawn.js";
import { createTimeoutState, killCommand, stalled, timedOut, touch } from "../src/runner/lifecycle.js";

test("builds a child argv with per-agent tool control", () => {
  const args = buildChildArgs({
    agent: {
      name: "forge-seeker",
      instructions: "read only",
      tools: ["read", "grep"],
      excludeTools: ["write"],
      model: "inherit",
      thinking: "low",
    },
    sessionDir: "/tmp/session",
    noMcp: true,
  });

  assert.deepEqual(args, [
    "--mode",
    "rpc",
    "--session-dir",
    "/tmp/session",
    "--tools",
    "read,grep",
    "--exclude-tools",
    "write",
    "--thinking",
    "low",
    "--no-mcp",
    "--append-system-prompt",
    "read only",
  ]);
});

test("builds a child argv with a resolved model, thinking level and name", () => {
  const args = buildChildArgs({
    agent: {
      name: "forge-worker",
      instructions: "build",
      tools: ["read"],
      excludeTools: [],
      model: "inherit",
      thinking: "inherit",
    },
    sessionDir: "/tmp/session",
    selection: { provider: "anthropic", id: "claude-sonnet-4-5", thinking: "high" },
    name: "forge-forge-worker-abc",
  });

  assert.deepEqual(args, [
    "--mode",
    "rpc",
    "--session-dir",
    "/tmp/session",
    "--name",
    "forge-forge-worker-abc",
    "--tools",
    "read",
    "--provider",
    "anthropic",
    "--model",
    "claude-sonnet-4-5",
    "--thinking",
    "high",
    "--append-system-prompt",
    "build",
  ]);
});

test("child argv exposes the mediated ledger tools from built-in frontmatter", () => {
  const scratch = mkdtempSync(join(tmpdir(), "forge-registry-"));
  const registry = loadRegistry({
    root: scratch,
    userDir: join(scratch, "user"),
    projectDir: join(scratch, "project"),
  });

  const planner = registry.byName.get("forge-planner");
  assert.ok(planner, "built-in forge-planner is registered");
  const plannerArgs = buildChildArgs({ agent: planner });
  const plannerTools = plannerArgs[plannerArgs.indexOf("--tools") + 1].split(",");
  assert.ok(plannerTools.includes("forge_planner_draft"),
    `--tools must expose forge_planner_draft, got: ${plannerTools.join(",")}`);

  const worker = registry.byName.get("forge-worker");
  assert.ok(worker, "built-in forge-worker is registered");
  const workerArgs = buildChildArgs({ agent: worker });
  const workerTools = workerArgs[workerArgs.indexOf("--tools") + 1].split(",");
  for (const tool of ["forge_task_state", "forge_feature_state", "forge_evidence"]) {
    assert.ok(workerTools.includes(tool), `--tools must expose ${tool}, got: ${workerTools.join(",")}`);
  }
});

test("timeout math distinguishes stall and total timeout", () => {
  const state = createTimeoutState(1000);
  const config = { stallTimeoutMs: 50, totalTimeoutMs: 500 };
  assert.equal(stalled(state, config, 1050), true);
  assert.equal(stalled(state, config, 1049), false);
  touch(state, 1100);
  assert.equal(stalled(state, config, 1120), false);
  assert.equal(timedOut(state, config, 1500), true);
});

test("kill strategy is process-group aware on POSIX and taskkill on Windows", () => {
  assert.deepEqual(killCommand(123, "linux"), { command: "kill", args: ["-TERM", "-123"] });
  assert.deepEqual(killCommand(123, "win32"), { command: "taskkill", args: ["/pid", "123", "/T", "/F"] });
});
