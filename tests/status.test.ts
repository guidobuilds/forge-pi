import assert from "node:assert/strict";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { createRun, writeRun } from "../src/state/runs.js";
import { writeDraft } from "../src/state/store.js";
import { markForgeActive, resetForgeSession, setOrchestratorSelection } from "../src/state/forge-session.js";
import { registerStatusTool } from "../src/tools/status.js";
import { makePlan } from "./helpers/plan.js";
import { tempProject } from "./helpers/temp-project.js";

test("forge_status reports the active slug, effective models and runs", async () => {
  const root = tempProject();
  writeDraft(root, "demo", makePlan());
  const run = createRun({ agent: "forge-worker", task: "build demo" });
  run.status = "completed";
  run.model = "anthropic/claude-sonnet-4-5";
  writeRun(root, "demo", run);

  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerStatusTool(
    { registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool) } as never,
    { root, config: defaultConfig() },
  );

  const tool = tools.find((item) => item.name === "forge_status");
  assert.ok(tool);
  const result = (await tool.execute("id", {}, undefined, undefined, {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "high",
    modelRegistry: {
      getAvailable: () => [
        { provider: "anthropic", id: "claude-sonnet-4-5" },
        { provider: "anthropic", id: "claude-haiku-4-5" },
      ],
    },
  })) as {
    content: Array<{ type: string; text: string }>;
    details: {
      slug: string;
      runs: Array<{ runId: string }>;
      models: { parent: string; available: string[] };
    };
  };
  const status = result.details;

  assert.ok(Array.isArray(result.content));
  assert.equal(status.slug, "demo");
  assert.equal(status.runs[0].runId, run.runId);
  assert.equal(status.models.parent, "anthropic/claude-sonnet-4-5");
  assert.ok(status.models.available.includes("anthropic/claude-haiku-4-5"));
});

test("forge_status does not hardcode the forge-pi slug", async () => {
  const root = tempProject();
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerStatusTool(
    { registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool) } as never,
    { root, config: defaultConfig() },
  );
  const status = (await tools[0].execute("id", {}, undefined, undefined, {})) as { details: { slug: string } };
  assert.equal(status.details.slug, "default");
  assert.deepEqual((status.details as unknown as {
    orchestrator: { active: boolean; model: string | null; thinking: string | null };
  }).orchestrator, { active: false, model: null, thinking: null });
});

test("forge_status reports the applied orchestrator selection once active", async () => {
  resetForgeSession();
  const root = tempProject();
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerStatusTool(
    { registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool) } as never,
    { root, config: defaultConfig() },
  );
  try {
    markForgeActive();
    setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
    const status = (await tools[0].execute("id", {}, undefined, undefined, {})) as {
      details: { orchestrator: { active: boolean; model: string | null; thinking: string | null } };
    };
    assert.deepEqual(status.details.orchestrator, { active: true, model: "claude-sonnet-4-5", thinking: "high" });
  } finally {
    resetForgeSession();
  }
});
