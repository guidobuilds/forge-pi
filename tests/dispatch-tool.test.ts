import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { createRun, listRuns } from "../src/state/runs.js";
import { registerDispatchTool } from "../src/tools/dispatch.js";
import {
  forgeStatusLabel,
  markForgeActive,
  resetForgeSession,
  setOrchestratorSelection,
} from "../src/state/forge-session.js";
import { tempProject } from "./helpers/temp-project.js";

const fake = join(process.cwd(), "tests", "fixtures", "fake-pi-rpc.mjs");

function fakeCommand(root: string): string {
  const path = join(root, "fake-pi");
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`);
  chmodSync(path, 0o755);
  return path;
}

test("forge_dispatch streams updates, persists the run, updates the UI and records usage", async () => {
  const root = tempProject();
  resetForgeSession();
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const config = { ...defaultConfig(), rpcCommand: fakeCommand(root) };
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  const usages: unknown[] = [];
  const statuses: Array<string | undefined> = [];
  const widgets: Array<string[] | undefined> = [];

  registerDispatchTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        tools.push(tool),
      appendUsage: (record: unknown) => usages.push(record),
    } as never,
    { root, config },
  );

  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);

  const updates: Array<{ details?: { runs: Array<{ status: string; lastTool?: string }> } }> = [];
  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "events";
  try {
    const result = (await tool.execute(
      "tool-1",
      { agent: "forge-seeker", prompt: "map auth", effort: "high" },
      undefined,
      (partial: { details?: { runs: unknown[] } }) => updates.push(partial as never),
      {
        model: { provider: "anthropic", id: "claude-sonnet-4-5" },
        thinkingLevel: "high",
        modelRegistry: {
          getAvailable: () => [
            { provider: "anthropic", id: "claude-sonnet-4-5" },
            { provider: "anthropic", id: "claude-haiku-4-5" },
          ],
        },
        ui: {
          setStatus: (_key: string, value: string | undefined) => statuses.push(value),
          setWidget: (_key: string, lines: string[] | undefined) => widgets.push(lines),
        },
      },
    )) as {
      content: Array<{ type: string; text: string }>;
      details: { runs: Array<{ status: string; model?: string; thinking?: string; usage?: { total: number } }> };
    };

    const results = JSON.parse(result.content[0].text) as Array<{ status: string; text?: string }>;
    assert.equal(results[0].status, "success");
    assert.equal(results[0].text, "event done");

    const run = result.details.runs[0];
    assert.equal(run.status, "completed");
    assert.equal(run.model, "anthropic/claude-sonnet-4-5");
    assert.equal(run.thinking, "high");
    assert.equal(run.usage?.total, 127);

    assert.ok(updates.length > 0);
    assert.ok(updates.some((update) => update.details?.runs[0]?.lastTool?.includes("bash pnpm test")));
    assert.ok(statuses.some((value) => value?.includes("1 running")));
    assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/high");
    assert.ok(widgets.some((lines) => lines?.some((line) => line.includes("forge-seeker"))));
    assert.equal(widgets.at(-1), undefined);

    const persisted = listRuns(root, "default");
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].status, "completed");
    assert.equal(persisted[0].usage?.cost, 0.0123);

    assert.equal(usages.length, 1);
    assert.match(JSON.stringify(usages[0]), /forge-seeker/);
  } finally {
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});

test("forge_dispatch keeps a single forge status entry owned by forge-session", async () => {
  const root = tempProject();
  resetForgeSession();
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const config = { ...defaultConfig(), rpcCommand: fakeCommand(root) };
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  const statuses: Array<string | undefined> = [];

  registerDispatchTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        tools.push(tool),
    } as never,
    { root, config },
  );
  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);

  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "events";
  try {
    await tool.execute(
      "tool-2",
      { agent: "forge-seeker", prompt: "map auth", effort: "high" },
      undefined,
      undefined,
      {
        model: { provider: "anthropic", id: "claude-sonnet-4-5" },
        thinkingLevel: "high",
        modelRegistry: {
          getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
        },
        ui: {
          setStatus: (_key: string, value: string | undefined) => statuses.push(value),
        },
      },
    );

    // Single owner: assert the exact label vocabulary, not just substrings —
    // every write is the forge key, mid-flight is "N running", and the run
    // ends back on the selection label with nothing else in between.
    assert.ok(statuses.length > 2);
    assert.equal(statuses[0], "forge · 1 running");
    const selectionLabel = "forge · claude-sonnet-4-5/high";
    assert.ok(
      statuses.every(
        (value) => value === selectionLabel || /^forge · \d+ running$/.test(value ?? ""),
      ),
    );
    assert.equal(statuses.at(-1), selectionLabel);
  } finally {
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});

test("forge_dispatch clears the forge status only when forge is inactive", async () => {
  const root = tempProject();
  resetForgeSession();
  const config = { ...defaultConfig(), rpcCommand: fakeCommand(root) };
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  const statuses: Array<string | undefined> = [];

  registerDispatchTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        tools.push(tool),
    } as never,
    { root, config },
  );
  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);

  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "events";
  try {
    await tool.execute(
      "tool-3",
      { agent: "forge-seeker", prompt: "map auth", effort: "high" },
      undefined,
      undefined,
      {
        model: { provider: "anthropic", id: "claude-sonnet-4-5" },
        thinkingLevel: "high",
        modelRegistry: {
          getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
        },
        ui: {
          setStatus: (_key: string, value: string | undefined) => statuses.push(value),
        },
      },
    );

    assert.equal(statuses.at(-1), undefined);
  } finally {
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});

test("a throwing run keeps the lifecycle honest: no phantom count, footer restored, widget cleared", async () => {
  const root = tempProject();
  resetForgeSession();
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const config = { ...defaultConfig(), rpcCommand: fakeCommand(root) };
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  const statuses: Array<string | undefined> = [];
  const widgets: Array<string[] | undefined> = [];

  registerDispatchTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        tools.push(tool),
    } as never,
    { root, config },
  );
  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);

  const ctx = {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    modelRegistry: {
      getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
    },
    ui: {
      setStatus: (_key: string, value: string | undefined) => statuses.push(value),
      setWidget: (_key: string, lines: string[] | undefined) => widgets.push(lines),
    },
  };

  const runsDir = join(root, ".forge", "default", "runs");
  mkdirSync(runsDir, { recursive: true });
  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "events";
  try {
    // Sabotage: an unwritable runs directory makes writeRun throw (EACCES)
    // mid-run, the same way a throwing host onUpdate would.
    chmodSync(runsDir, 0o555);
    await assert.rejects(
      tool.execute(
        "tool-throw",
        { agent: "forge-seeker", prompt: "map auth", effort: "high" },
        undefined,
        undefined,
        ctx,
      ),
      /EACCES/,
    );

    // (a) no phantom count: the footer is back to the model label...
    assert.equal(forgeStatusLabel(), "forge · claude-sonnet-4-5/high");
    // ...and the last push is that same settled label, not "N running".
    assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/high");
    // (b) the footer ends on the model label, never the run count.
    assert.ok(!statuses.at(-1)?.includes("running"));
    // (c) the forge-runs widget is cleared (no phantom row).
    assert.equal(widgets.at(-1), undefined);

    // A healthy dispatch right after still recovers: the count was not inflated
    // by the failed run, so the mid-flight label is exactly "1 running".
    chmodSync(runsDir, 0o755);
    statuses.length = 0;
    widgets.length = 0;
    await tool.execute(
      "tool-after-throw",
      { agent: "forge-seeker", prompt: "map auth", effort: "high" },
      undefined,
      undefined,
      ctx,
    );
    assert.ok(statuses.some((value) => value === "forge · 1 running"));
    assert.ok(!statuses.some((value) => value === "forge · 2 running"));
    assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/high");
    assert.equal(widgets.at(-1), undefined);
  } finally {
    chmodSync(runsDir, 0o755);
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});

test("the widget caps at 3 rows with a '+N more' marker and streaming stays a plain string[]", async () => {
  const root = tempProject();
  resetForgeSession();
  markForgeActive();
  const config = { ...defaultConfig(), rpcCommand: fakeCommand(root) };
  const tools: Array<{
    name: string;
    execute: (...args: unknown[]) => Promise<unknown>;
    renderCall?: (...args: unknown[]) => unknown;
    renderResult?: (...args: unknown[]) => unknown;
  }> = [];

  registerDispatchTool(
    {
      registerTool: (tool: never) => tools.push(tool as never),
    } as never,
    { root, config },
  );
  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);

  const updates: Array<{ content: Array<{ type: string; text: string }> }> = [];
  const widgets: Array<string[] | undefined> = [];
  const statuses: Array<string | undefined> = [];

  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "events";
  try {
    await tool.execute(
      "tool-parallel",
      {
        parallel: Array.from({ length: 6 }, (_, i) => ({
          agent: "forge-seeker",
          prompt: `map surface ${i}`,
        })),
      },
      undefined,
      (partial: unknown) => updates.push(partial as { content: Array<{ type: string; text: string }> }),
      {
        modelRegistry: {
          getAvailable: () => [{ provider: "anthropic", id: "claude-haiku-4-5" }],
        },
        ui: {
          setStatus: (_key: string, value: string | undefined) => statuses.push(value),
          setWidget: (_key: string, lines: string[] | undefined) => widgets.push(lines),
        },
      },
    );

    // Streaming path: plain string[] widget lines, no component, no ui needed.
    assert.ok(widgets.length > 0);
    for (const lines of widgets) {
      if (lines === undefined) continue;
      assert.ok(lines.length <= 4, `widget too tall: ${lines.length}`);
      for (const line of lines) assert.equal(typeof line, "string");
    }
    // The 6-row in-flight widget is capped at 3 rows plus the marker.
    assert.ok(
      widgets.some((lines) => lines?.at(-1) === "  … +3 more"),
      `expected a +3 more marker, got: ${JSON.stringify(widgets)}`,
    );
    // The streamed summary is now ONE aggregate line (collapsed = summary,
    // widget = detail): no per-run rows, no `… +N more` marker.
    const finalSummary = updates.at(-1)!.content[0].text;
    assert.ok(!finalSummary.includes("\n"), finalSummary);
    assert.match(finalSummary, /^\d+ runs? · /);
    assert.ok(!finalSummary.includes("forge-seeker"), finalSummary);
    // forgeStatusLabel() values are unchanged (no selection applied here, so
    // the settled label is the bare "forge").
    assert.ok(statuses.some((value) => value === "forge · 6 running"));
    assert.equal(statuses.at(-1), "forge");

const renderText = (component: unknown): string =>
  (component as { render: (width: number) => readonly string[] })
    .render(200)
    .map((line) => line.trimEnd())
    .join("\n");

const renderCall = tool.renderCall as
  | ((...args: unknown[]) => unknown)
  | undefined;
const renderResult = tool.renderResult as
  | ((...args: unknown[]) => unknown)
  | undefined;

    // Collapsed renderCall: heading only for a single task.
    const callCollapsed = renderText(
      renderCall?.({ agent: "forge-seeker", prompt: "map auth" }),
    );
    assert.equal(callCollapsed, "forge dispatch · forge-seeker");
    // Expanded renderCall (Ctrl+O): heading plus every task line.
    const callExpanded = renderText(
      renderCall?.(
        {
          parallel: [
            { agent: "a", prompt: "one" },
            { agent: "b", prompt: "two" },
            { agent: "c", prompt: "three" },
            { agent: "d", prompt: "four" },
          ],
        },
        undefined,
        { expanded: true },
      ),
    );
    assert.match(callExpanded, /forge dispatch · parallel \(4\)/);
    assert.ok(callExpanded.includes("four"));

    // Collapsed renderCall for parallel: heading + up to 3 clamped task lines.
    const callParallel = renderText(
      renderCall?.({
        parallel: [
          { agent: "a", prompt: "one" },
          { agent: "b", prompt: "two" },
          { agent: "c", prompt: "three" },
          { agent: "d", prompt: "four" },
        ],
      }),
    );
    assert.equal(callParallel.split("\n").length, 5); // heading + 3 lines + marker

    const base = createRun({ agent: "forge-worker", task: "build" });
    const done = {
      ...base,
      status: "completed" as const,
      toolCalls: 2,
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2, cost: 0.02 },
    };
    // renderResult collapsed: ONE aggregate summary line — no per-run rows
    // (the forge-runs widget carries the live per-run detail; collapsed rows
    // printed every agent twice). The summary still carries the cost.
    const resultCollapsed = renderText(
      renderResult?.({ details: { runs: [done], results: [] }, content: [] }, { expanded: false }),
    );
    assert.match(resultCollapsed, /^1 run · 1 completed · \d+\.\ds · \$0\.02$/, resultCollapsed);
    assert.ok(!resultCollapsed.includes("\n"), resultCollapsed);
    assert.ok(!resultCollapsed.includes("✓ forge-worker"), resultCollapsed);
    assert.ok(!resultCollapsed.includes("tools"), resultCollapsed);
    assert.ok(!resultCollapsed.includes("total cost"));

    // renderResult expanded: detail lines and total cost — and NO duplicate of
    // the heading or the task prompts (renderCall already carries them; the
    // old fallback re-printed them on every Ctrl+O flip).
    const resultExpanded = renderText(
      renderResult?.(
        { details: { runs: [done], results: [] }, content: [] },
        { expanded: true },
        undefined,
        { args: { agent: "forge-worker", prompt: "build auth" } },
      ),
    );
    assert.match(resultExpanded, /task: build/);
    assert.match(resultExpanded, /✓ forge-worker · 2 tools · \$0\.02/);
    assert.ok(resultExpanded.includes("total cost: $0.0200"));
    // Regression (FIX 1): no second heading, no task prompt in the result.
    assert.ok(!resultExpanded.includes("forge dispatch ·"), resultExpanded);
    assert.ok(!resultExpanded.includes("build auth"), resultExpanded);
  } finally {
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});
