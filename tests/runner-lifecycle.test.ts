import assert from "node:assert/strict";
import test from "node:test";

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
