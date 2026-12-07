import assert from "node:assert/strict";
import test from "node:test";

import {
  applyRunEvent,
  createRun,
  finishRun,
  formatDuration,
  formatRunLine,
  listRuns,
  pidAlive,
  reconcileRuns,
  writeRun,
} from "../src/state/runs.js";
import { tempProject } from "./helpers/temp-project.js";

test("runs are written, listed newest first and finish atomically", () => {
  const root = tempProject();
  const first = createRun({ agent: "forge-seeker", task: "map auth" });
  first.startedAt = "2026-01-01T00:00:00.000Z";
  writeRun(root, "demo", first);

  const second = createRun({ agent: "forge-worker", task: "build auth" });
  second.startedAt = "2026-01-02T00:00:00.000Z";
  writeRun(root, "demo", second);

  const listed = listRuns(root, "demo");
  assert.deepEqual(
    listed.map((run) => run.agent),
    ["forge-worker", "forge-seeker"],
  );

  finishRun(root, "demo", first, "completed", {
    usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, total: 12, cost: 0.001 },
  });
  const completed = listRuns(root, "demo").find((run) => run.runId === first.runId);
  assert.equal(completed?.status, "completed");
  assert.equal(completed?.usage?.total, 12);
  assert.ok(completed?.endedAt);
});

test("run events update turns, tools, usage and model", () => {
  const run = createRun({ agent: "forge-worker", task: "build" });
  applyRunEvent(run, { type: "agent_start" });
  applyRunEvent(run, { type: "turn_start" });
  applyRunEvent(run, {
    type: "tool_execution_start",
    toolName: "bash",
    args: { command: "pnpm test --watch" },
  });
  applyRunEvent(run, {
    type: "message_end",
    message: {
      role: "assistant",
      model: "claude-sonnet-4-5",
      provider: "anthropic",
      usage: {
        input: 100,
        output: 20,
        cacheRead: 5,
        cacheWrite: 2,
        totalTokens: 127,
        cost: { total: 0.0123 },
      },
    },
  });

  assert.equal(run.status, "running");
  assert.equal(run.turns, 1);
  assert.equal(run.toolCalls, 1);
  assert.match(run.lastTool ?? "", /bash pnpm test/);
  assert.equal(run.model, "anthropic/claude-sonnet-4-5");
  assert.equal(run.usage?.total, 127);
  assert.equal(run.usage?.cost, 0.0123);
});

test("reconcile marks a run with a dead pid as stale and keeps a live one", () => {
  const root = tempProject();
  const stale = createRun({ agent: "forge-worker", task: "stale" });
  stale.status = "running";
  stale.pid = 999_999;
  writeRun(root, "demo", stale);

  const live = createRun({ agent: "forge-seeker", task: "live" });
  live.status = "running";
  live.pid = process.pid;
  writeRun(root, "demo", live);

  const runs = reconcileRuns(root, "demo");
  const staleAfter = runs.find((run) => run.runId === stale.runId);
  const liveAfter = runs.find((run) => run.runId === live.runId);

  assert.equal(staleAfter?.status, "stale");
  assert.equal(staleAfter?.error, "The subagent process is no longer running");
  assert.equal(liveAfter?.status, "running");
});

test("pidAlive only accepts real pids", () => {
  assert.equal(pidAlive(process.pid), true);
  assert.equal(pidAlive(999_999), false);
  assert.equal(pidAlive(undefined), false);
});

test("run formatting is compact and expandable", () => {
  const run = createRun({ agent: "forge-worker", task: "build auth" });
  run.status = "completed";
  run.toolCalls = 2;
  run.model = "anthropic/claude-sonnet-4-5";
  run.thinking = "high";
  run.usage = { input: 100, output: 20, cacheRead: 0, cacheWrite: 0, total: 120, cost: 0.01 };
  run.endedAt = run.startedAt;

  const collapsed = formatRunLine(run);
  assert.match(collapsed, /forge-worker/);
  assert.match(collapsed, /anthropic\/claude-sonnet-4-5/);
  assert.match(collapsed, /120 tok/);

  const expanded = formatRunLine(run, { expanded: true });
  assert.match(expanded, /task: build auth/);
  assert.equal(formatDuration(run), "0:00");
});
