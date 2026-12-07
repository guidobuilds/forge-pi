import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { listRuns } from "../src/state/runs.js";
import { registerDispatchTool } from "../src/tools/dispatch.js";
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
    assert.ok(statuses.at(-1) === undefined);
    assert.ok(widgets.some((lines) => lines?.some((line) => line.includes("forge-seeker"))));
    assert.equal(widgets.at(-1), undefined);

    const persisted = listRuns(root, "default");
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].status, "completed");
    assert.equal(persisted[0].usage?.cost, 0.0123);

    assert.equal(usages.length, 1);
    assert.match(JSON.stringify(usages[0]), /forge-seeker/);
  } finally {
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});
