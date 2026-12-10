import assert from "node:assert/strict";
import test from "node:test";

import { applyRunEvent, createRun, type RunRecord } from "../src/state/runs.js";
import { describeActivity, toolTarget, toolTargetArg } from "../src/ui/activity.js";

function run(overrides: Partial<RunRecord> = {}): RunRecord {
  const base = createRun({ agent: "forge-worker", task: "build auth" });
  return { ...base, ...overrides };
}

test("toolTarget extracts the command/path/pattern/query/url argument", () => {
  assert.equal(toolTarget("bash", { command: "pnpm  test\n--watch" }), "bash pnpm test --watch");
  assert.equal(toolTarget("read", { path: "src/auth/session.ts" }), "read src/auth/session.ts");
  assert.equal(toolTarget("read", { file_path: "a.ts" }), "read a.ts");
  assert.equal(toolTarget("grep", { pattern: "x", query: "ignored" }), "grep x");
  assert.equal(toolTarget("fetch", { url: "https://x" }), "fetch https://x");
  assert.equal(toolTarget("read", {}), "read");
  assert.equal(toolTarget("read", undefined), "read");
  assert.equal(toolTarget(undefined, { path: "a.ts" }), "tool a.ts");
});

test("toolTargetArg returns undefined when there is no usable target", () => {
  assert.equal(toolTargetArg("bash", { command: "" }), undefined);
  assert.equal(toolTargetArg("bash", null), undefined);
  assert.equal(toolTargetArg("bash", { command: "ls" }), "ls");
});

test("toolLabel keeps the original 70-char cap on the target only", () => {
  const long = "x".repeat(80);
  const r = run({});
  applyRunEvent(r, { type: "tool_execution_start", toolName: "bash", args: { command: long } });
  // 69 target chars + ellipsis, prefixed by the untouched tool name.
  assert.equal(r.lastTool, `bash ${"x".repeat(69)}…`);

  const r2 = run({});
  applyRunEvent(r2, { type: "tool_execution_start", toolName: "bash", args: { command: "ok" } });
  assert.equal(r2.lastTool, "bash ok");
});

test("describeActivity: error statuses show the first error line, else the status", () => {
  assert.equal(
    describeActivity(run({ status: "failed", error: 'Unknown model "x"\nsecond line' })),
    'Unknown model "x"',
  );
  assert.equal(
    describeActivity(run({ status: "stalled", error: "The subagent process is no longer running" })),
    "The subagent process is no longer runni…",
  );
  assert.equal(describeActivity(run({ status: "timeout" })), "timeout");
  assert.equal(describeActivity(run({ status: "stale" })), "stale");
});

test("describeActivity: error text is clamped to 40", () => {
  const out = describeActivity(run({ status: "failed", error: "y".repeat(60) }));
  assert.equal(out, `${"y".repeat(39)}…`);
  assert.equal([...out].length, 40);
});

test("describeActivity: aborted wins over tool activity", () => {
  assert.equal(
    describeActivity(run({ status: "aborted", turns: 3, lastTool: "bash pnpm test" })),
    "aborted",
  );
});

test("describeActivity: retrying and compacting are transient states", () => {
  assert.equal(describeActivity(run({ status: "retrying", turns: 2 })), "retrying");
  assert.equal(describeActivity(run({ status: "compacting", turns: 2 })), "compacting");
});

test("describeActivity: zero turns means starting", () => {
  assert.equal(describeActivity(run({ status: "running", turns: 0 })), "starting");
  assert.equal(describeActivity(run({ status: "pending" })), "starting");
});

test("describeActivity: verb phrases for known tools", () => {
  const cases: Array<[string, Record<string, string>, string]> = [
    ["read", { path: "src/auth/session.ts" }, "reading src/auth/session.ts"],
    ["edit", { path: "src/a.ts" }, "editing src/a.ts"],
    ["write", { path: "src/a.ts" }, "editing src/a.ts"],
    ["multiedit", { path: "src/a.ts" }, "editing src/a.ts"],
    ["patch", { path: "src/a.ts" }, "editing src/a.ts"],
    ["bash", { command: "pnpm test" }, "running pnpm test"],
    ["shell", { command: "ls" }, "running ls"],
    ["exec", { command: "ls" }, "running ls"],
    ["grep", { pattern: "auth" }, "searching auth"],
    ["search", { pattern: "auth" }, "searching auth"],
    ["glob", { pattern: "*.ts" }, "searching *.ts"],
    ["find", { pattern: "*.ts" }, "searching *.ts"],
    ["ls", { path: "src" }, "listing src"],
    ["list", { path: "src" }, "listing src"],
    ["fetch", { url: "https://x" }, "fetching https://x"],
    ["webfetch", { url: "https://x" }, "fetching https://x"],
    ["forge_dispatch", { agent: "forge-seeker", prompt: "map" }, "dispatching"],
    ["forge_status", {}, "checking status"],
    ["forge_doctor", {}, "checking status"],
  ];
  for (const [toolName, args, expected] of cases) {
    assert.equal(describeActivity(run({ status: "running", turns: 1, lastTool: toolTarget(toolName, args) })), expected, toolName);
  }
});

test("describeActivity: unknown tools fall back to using <tool>", () => {
  assert.equal(describeActivity(run({ status: "running", turns: 1, lastTool: "mcp__x__render" })), "using mcp__x__render");
  assert.equal(
    describeActivity(run({ status: "running", turns: 1, lastTool: "mcp__x__render out.png" })),
    "using mcp__x__render out.png",
  );
});

test("describeActivity: a failed tool does not recolor the run", () => {
  assert.equal(
    describeActivity(run({ status: "running", turns: 2, lastTool: "bash pnpm test (error)" })),
    "running pnpm test",
  );
});

test("describeActivity: the target is clamped to 29", () => {
  const out = describeActivity(run({ status: "running", turns: 1, lastTool: "read " + "z".repeat(50) }));
  assert.equal(out, `reading ${"z".repeat(28)}…`);
});

test("describeActivity: turns without a tool mean thinking", () => {
  assert.equal(describeActivity(run({ status: "running", turns: 2 })), "thinking");
  assert.equal(describeActivity(run({ status: "completed", turns: 5 })), "thinking");
});
