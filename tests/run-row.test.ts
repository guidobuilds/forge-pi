import assert from "node:assert/strict";
import test from "node:test";

import { visibleWidth } from "@earendil-works/pi-tui";

import { createRun, formatDuration, type RunRecord } from "../src/state/runs.js";
import { formatRunRow, formatRunRows, formatRunSummary } from "../src/ui/run-row.js";

function run(overrides: Partial<RunRecord> = {}): RunRecord {
  const base = createRun({ agent: "forge-worker", task: "build auth" });
  base.startedAt = "2026-01-01T00:00:00.000Z";
  return { ...base, ...overrides };
}

function activeRun(): RunRecord {
  const r = run({ status: "running", turns: 2, toolCalls: 3 });
  r.lastTool = "read src/auth/session.ts";
  r.startedAt = new Date(Date.now() - 42_000).toISOString();
  return r;
}

test("collapsed active row: glyph, agent, activity, tools, duration", () => {
  const line = formatRunRow(activeRun());
  assert.match(line, /^⏳ forge-worker · reading src\/auth\/session\.ts · 3 tools · 0:4[0-9]$/);
  assert.ok(visibleWidth(line) <= 72);
});

// FIX 1 regression: the active row's ⏳ glyph measured 1 cell under our old
// approximate table but 2 under the host's own measure. These checks assert
// the budget with the REAL host visibleWidth so any future glyph divergence
// fails the suite.
test("FIX 1: the ⏳-prefixed active row fits the budget BY THE HOST MEASURE", () => {
  assert.equal(visibleWidth("⏳"), 2); // the host really gives ⏳ 2 cells
  const line = formatRunRow(activeRun());
  assert.match(line, /^⏳ /);
  assert.ok(visibleWidth(line) <= 72, `host cells: ${visibleWidth(line)} — ${line}`);
});

test("FIX 1: ⭐, emoji and ZWJ-emoji rows fit the budget BY THE HOST MEASURE", () => {
  assert.equal(visibleWidth("⭐"), 2);
  assert.equal(visibleWidth("👨‍👩‍👧‍👦"), 2); // ZWJ family = one wide cluster
  const star = run({ status: "running", turns: 2, toolCalls: 3, agent: "⭐-watcher" });
  star.lastTool = "watch src";
  const starRow = formatRunRow(star);
  assert.match(starRow, /^⏳ ⭐-watcher ·/);
  assert.ok(visibleWidth(starRow) <= 72, `host cells: ${visibleWidth(starRow)} — ${starRow}`);

  const family = run({ status: "running", turns: 2, toolCalls: 3, agent: "👨‍👩‍👧‍👦-team" });
  family.lastTool = "review docs";
  const familyRow = formatRunRow(family);
  assert.ok(visibleWidth(familyRow) <= 72, `host cells: ${visibleWidth(familyRow)} — ${familyRow}`);
});

test("collapsed completed row: glyph, agent, tools, cost — no duration", () => {
  const r = run({
    status: "completed",
    turns: 4,
    toolCalls: 12,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 120, cost: 0.09 },
  });
  assert.equal(formatRunRow(r), "✓ forge-worker · 12 tools · $0.09");
});

test("collapsed completed row omits a zero cost", () => {
  const r = run({ status: "completed", toolCalls: 1, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 5, cost: 0 } });
  assert.equal(formatRunRow(r), "✓ forge-worker · 1 tool");
});

test("collapsed failed row leads with the error", () => {
  const r = run({ agent: "forge-planner", status: "failed", error: 'Unknown model "x"' });
  assert.equal(formatRunRow(r), '✗ forge-planner · Unknown model "x"');
});

test("collapsed aborted row", () => {
  const r = run({ status: "aborted", toolCalls: 2 });
  assert.match(formatRunRow(r), /^⊘ forge-worker · aborted · 2 tools$/);
});

test("collapsed rows never mention model, thinking or tokens", () => {
  const r = run({
    status: "completed",
    toolCalls: 3,
    model: "anthropic/claude-sonnet-4-5",
    thinking: "high",
    usage: { input: 1000, output: 200, cacheRead: 0, cacheWrite: 0, total: 1200, cost: 0.01 },
  });
  const line = formatRunRow(r);
  assert.ok(!line.includes("claude"));
  assert.ok(!line.includes("high"));
  assert.ok(!line.includes("tok"));
});

test("every collapsed row stays within the 72-column budget", () => {
  const r = run({
    status: "running",
    turns: 1,
    toolCalls: 99,
    agent: "forge-worker-with-a-very-long-name-indeed",
    lastTool: "read " + "src/auth/session/".repeat(8),
    startedAt: new Date(Date.now() - 3661_000).toISOString(),
  });
  const line = formatRunRow(r);
  assert.ok(visibleWidth(line) <= 72, `too wide: ${visibleWidth(line)} — ${line}`);
  assert.ok(line.endsWith("…"));
});

test("CJK/emoji rows are bounded in terminal CELLS, not code points (FIX 2)", () => {
  // 40 CJK agent chars = 80 cells; the row must clamp to ≤ 72 cells.
  const cjk = run({ status: "running", turns: 2, toolCalls: 3, agent: "汉".repeat(40) });
  cjk.lastTool = "read " + "文件".repeat(30);
  const lineCjk = formatRunRow(cjk);
  assert.ok(visibleWidth(lineCjk) <= 72, `cells: ${visibleWidth(lineCjk)} — ${lineCjk}`);
  assert.ok(lineCjk.includes("…"));

  const emoji = run({
    status: "running",
    turns: 2,
    toolCalls: 3,
    agent: "agent-🚀-family-👨‍👩‍👧‍👦",
  });
  emoji.lastTool = "bash " + "🎉".repeat(40);
  const lineEmoji = formatRunRow(emoji);
  assert.ok(visibleWidth(lineEmoji) <= 72, `cells: ${visibleWidth(lineEmoji)} — ${lineEmoji}`);

  // Summary/widget lists inherit the same bound.
  for (const line of formatRunRows([cjk, emoji], { max: 3 })) {
    assert.ok(visibleWidth(line) <= 72, `too wide: ${visibleWidth(line)}`);
  }
});

test("expanded row builds the detail lines and adds a model: line (advisory C)", () => {
  const r = run({
    status: "failed",
    toolCalls: 1,
    task: "build the auth flow",
    lastTool: "bash pnpm test",
    model: "anthropic/claude-sonnet-4-5",
    thinking: "high",
    sessionDir: "/tmp/session",
    pid: 4242,
    error: "boom",
  });
  const expanded = formatRunRow(r, { expanded: true });
  const lines = expanded.split("\n");
  assert.match(lines[0], /✗ forge-worker/);
  assert.ok(lines.some((l) => l === "   task: build the auth flow"));
  assert.ok(lines.some((l) => l === "   last: bash pnpm test"));
  assert.ok(lines.some((l) => l === "   model: anthropic/claude-sonnet-4-5/high"));
  assert.ok(lines.some((l) => l === "   session: /tmp/session"));
  assert.ok(lines.some((l) => l === "   pid: 4242"));
  assert.ok(lines.some((l) => l === "   error: boom"));
});

test("formatRunRows caps at max and appends the +N more marker", () => {
  const rows = Array.from({ length: 5 }, (_, i) => run({ agent: `agent-${i}`, status: "completed" }));
  const lines = formatRunRows(rows, { max: 3 });
  assert.equal(lines.length, 4);
  assert.equal(lines[3], "  … +2 more");
  assert.match(lines[0], /agent-0/);
  assert.ok(!lines.join("\n").includes("agent-3"));
});

test("formatRunRows emits no marker at exactly max", () => {
  const rows = Array.from({ length: 3 }, (_, i) => run({ agent: `agent-${i}`, status: "completed" }));
  const lines = formatRunRows(rows, { max: 3 });
  assert.equal(lines.length, 3);
  assert.ok(!lines.join("\n").includes("+0 more"));
});

test("formatRunRows is not capped when expanded", () => {
  const rows = Array.from({ length: 5 }, (_, i) => run({ agent: `agent-${i}`, status: "completed" }));
  const lines = formatRunRows(rows, { max: 3, expanded: true });
  assert.equal(lines.length, 5);
});

test("formatRunRows emits every row under the cap without a marker", () => {
  const rows = Array.from({ length: 2 }, (_, i) => run({ agent: `agent-${i}`, status: "completed" }));
  const lines = formatRunRows(rows, { max: 5 });
  assert.equal(lines.length, 2);
});

test("formatRunRows honours a custom moreIndent", () => {
  const rows = Array.from({ length: 4 }, () => run({ status: "completed" }));
  assert.equal(formatRunRows(rows, { max: 1, moreIndent: "    " }).at(-1), "    … +3 more");
});

const T0 = Date.parse("2026-01-01T00:00:00.000Z");

function endedRun(overrides: Partial<RunRecord> & { startMs?: number; endMs?: number } = {}): RunRecord {
  const { startMs = 0, endMs = startMs + 10_000, ...rest } = overrides;
  return run({
    startedAt: new Date(T0 + startMs).toISOString(),
    endedAt: new Date(T0 + endMs).toISOString(),
    ...rest,
  });
}

test("formatRunSummary tallies statuses, span and cost on ONE line", () => {
  const runs = [
    endedRun({ status: "completed", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 10, cost: 0.001 } }),
    endedRun({ status: "completed", startMs: 1_000, endMs: 20_000, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 10, cost: 0.0032 } }),
    endedRun({ startMs: 2_000, endMs: 42_500, status: "failed", error: "boom" }),
  ];
  const line = formatRunSummary(runs);
  // Exact shape: count by status, zero buckets omitted, failed counts as error.
  assert.equal(line, "3 runs · 2 completed · 1 error · 42.5s · $0.0042");
  // Never wraps: exactly one line.
  assert.ok(!line.includes("\n"));
});

test("formatRunSummary: all completed, longest span drives the duration", () => {
  const runs = [
    endedRun({ status: "completed", endMs: 5_000 }),
    endedRun({ status: "completed", startMs: 1_000, endMs: 30_000 }),
    endedRun({ status: "completed", startMs: 2_000, endMs: 8_000 }),
  ];
  assert.equal(formatRunSummary(runs), "3 runs · 3 completed · 30.0s");
});

test("formatRunSummary omits the cost segment when the total is 0", () => {
  const r = endedRun({
    status: "failed",
    error: 'Unknown model "x"',
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 5, cost: 0 },
  });
  const line = formatRunSummary([r]);
  assert.equal(line, "1 run · 1 error · 10.0s");
  assert.ok(!line.includes("$"));
});

test("formatRunSummary handles the empty list as `0 runs`", () => {
  assert.equal(formatRunSummary([]), "0 runs");
});

test("formatRunSummary spans ≥1m reuse the M:SS duration formatter", () => {
  const runs = [endedRun({ status: "completed", endMs: 83_000 })];
  // 83s through the shared formatter: 1 minute 23 seconds → 1:23.
  assert.equal(
    formatRunSummary(runs),
    `1 run · 1 completed · ${formatDuration({
      startedAt: new Date(0).toISOString(),
      endedAt: new Date(83_000).toISOString(),
    } as RunRecord)}`,
  );
  assert.ok(formatRunSummary(runs).endsWith("1:23"));
});
