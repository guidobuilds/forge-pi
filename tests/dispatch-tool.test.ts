import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { listRuns } from "../src/state/runs.js";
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
