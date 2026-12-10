import assert from "node:assert/strict";
import test from "node:test";

import { visibleWidth } from "@earendil-works/pi-tui";

import { formatDispatchHeading, formatDispatchTasks } from "../src/ui/dispatch-block.js";

const single = [{ agent: "forge-worker", prompt: "build the auth flow", effort: "high" }];

const parallel = [
  { agent: "forge-seeker", prompt: "map the auth surface end to end" },
  { agent: "forge-planner", prompt: "plan the migration", effort: "medium" },
  { agent: "forge-worker", prompt: "implement it" },
  { agent: "forge-worker", prompt: "test it" },
];

test("heading is agent-named for a single task", () => {
  assert.equal(formatDispatchHeading(single), "forge dispatch · forge-worker");
});

test("heading is parallel (N) for multiple tasks", () => {
  assert.equal(formatDispatchHeading(parallel), "forge dispatch · parallel (4)");
  assert.equal(formatDispatchHeading([]), "forge dispatch · …");
});

test("FIX 1: a 120-char agent heading fits the budget BY THE HOST MEASURE", () => {
  assert.equal(visibleWidth("⏳"), 2); // guard the host measure itself
  const long = formatDispatchHeading([{ agent: "a".repeat(120), prompt: "x" }]);
  assert.ok(visibleWidth(long) <= 72, `cells: ${visibleWidth(long)}`);
  assert.ok(long.startsWith("forge dispatch · "));
  assert.ok(long.endsWith("…"));
});

test("FIX 1: ⏳/⭐/ZWJ-emoji agent headings fit the budget BY THE HOST MEASURE", () => {
  for (const [glyph, name] of [["⏳", "hourglass"], ["⭐", "star"], ["👨‍👩‍👧‍👦", "family"]] as const) {
    const heading = formatDispatchHeading([{ agent: `${glyph}-${name}`, prompt: "x" }]);
    assert.match(heading, new RegExp(`^forge dispatch · ${glyph}-`));
    assert.ok(visibleWidth(heading) <= 72, `cells: ${visibleWidth(heading)} — ${heading}`);
  }
  // A 60-char CJK agent heading also stays inside the budget.
  const cjk = formatDispatchHeading([{ agent: "汉".repeat(60), prompt: "x" }]);
  assert.ok(visibleWidth(cjk) <= 72, `cells: ${visibleWidth(cjk)}`);
});

test("heading is clamped to the budget, keeping the prefix and the agent's tail (FIX 3)", () => {
  const long = formatDispatchHeading([{ agent: "a".repeat(120), prompt: "x" }]);
  assert.ok(visibleWidth(long) <= 72, `cells: ${visibleWidth(long)}`);
  assert.ok(long.startsWith("forge dispatch · "));
  assert.ok(long.endsWith("…"));
  // The agent segment (not the prefix) absorbs the truncation.
  assert.equal(long.slice("forge dispatch · ".length).length, 55);
});

test("heading clamps a CJK agent name in cells, not code points (FIX 3)", () => {
  const cjk = formatDispatchHeading([{ agent: "汉".repeat(60), prompt: "x" }]);
  assert.ok(visibleWidth(cjk) <= 72, `cells: ${visibleWidth(cjk)}`);
  assert.ok(cjk.startsWith("forge dispatch · "));
  assert.ok(cjk.endsWith("…"));
  // An ASCII name at the same code-point length fits without truncation.
  const ascii = formatDispatchHeading([{ agent: "a".repeat(55), prompt: "x" }]);
  assert.equal(ascii, `forge dispatch · ${"a".repeat(55)}`);
});

test("collapsed single task renders zero prompt lines", () => {
  assert.deepEqual(formatDispatchTasks(single), []);
});

test("collapsed parallel renders up to 3 clamped task lines", () => {
  const lines = formatDispatchTasks(parallel);
  assert.equal(lines.length, 4); // 3 task lines + marker
  assert.match(lines[0], /forge-seeker · map the auth surface end to end/);
  assert.match(lines[1], /forge-planner \[medium\] · plan the migration/);
  assert.ok(!lines.join("\n").includes("test it"));
});

test("collapsed parallel beyond 3 appends the +N more marker", () => {
  const lines = formatDispatchTasks(parallel);
  assert.equal(lines.length, 4); // 3 clamped task lines + the marker
  assert.equal(lines[3], "  … +1 more");
});

test("collapsed parallel appends +N more under the marker", () => {
  const lines = formatDispatchTasks(parallel, { max: 2 });
  assert.equal(lines[2], "  … +2 more");
});

test("collapsed exactly-max renders no marker", () => {
  const three = parallel.slice(0, 3);
  assert.equal(formatDispatchTasks(three).length, 3);
  assert.ok(!formatDispatchTasks(three).join("\n").includes("+0 more"));
});

test("expanded renders every task line, single task included", () => {
  const lines = formatDispatchTasks(single, { expanded: true });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /forge-worker \[high\] · build the auth flow/);
  assert.equal(formatDispatchTasks(parallel, { expanded: true }).length, 4);
});

test("every task line stays within the width budget", () => {
  const wide = [
    { agent: "forge-worker", prompt: "p".repeat(300) },
    { agent: "a-very-long-agent-name-indeed", prompt: "x".repeat(200), effort: "high" },
  ];
  for (const line of formatDispatchTasks(wide)) {
    assert.ok(visibleWidth(line) <= 72, `too wide: ${visibleWidth(line)}`);
  }
  for (const line of formatDispatchTasks(wide, { budget: 40 })) {
    assert.ok(visibleWidth(line) <= 40, `too wide: ${visibleWidth(line)}`);
  }
});

test("CJK/emoji task lines stay within the budget in cells, not code points (FIX 2)", () => {
  const wide = [
    { agent: "汉".repeat(40), prompt: "文件".repeat(40) },
    { agent: "agent-🚀", prompt: "🎉".repeat(60) },
  ];
  for (const line of formatDispatchTasks(wide)) {
    assert.ok(visibleWidth(line) <= 72, `too wide: ${visibleWidth(line)} — ${line}`);
    assert.ok(line.includes("…"));
  }
  // Expanded lines are clamped too.
  for (const line of formatDispatchTasks(wide, { expanded: true })) {
    assert.ok(visibleWidth(line) <= 72, `too wide: ${visibleWidth(line)}`);
  }
});
