import assert from "node:assert/strict";
import test from "node:test";

import { readPlan, writeDraft } from "../src/state/store.js";
import { registerAdversaryRecordTool } from "../src/tools/adversary-record.js";
import { makePlan } from "./helpers/plan.js";
import { tempProject } from "./helpers/temp-project.js";

function toolsFor(root: string) {
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerAdversaryRecordTool(
    { registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool), registerCommand: () => undefined } as never,
    root,
  );
  const tool = tools.find((item) => item.name === "forge_adversary_record");
  assert.ok(tool);
  return tool;
}

test("passing review requires current coverage and updates the feature", async () => {
  const root = tempProject();
  const plan = makePlan({
    risk: "low",
    features: [
      {
        id: "f1",
        behavior: "demo",
        verification: "test",
        risk: "low",
        state: "active",
        tasks: [{ id: "f1-t1", files: ["src/a.ts"], state: "done" }],
      },
    ],
  });
  writeDraft(root, "demo", plan);
  const tool = toolsFor(root);

  await tool.execute("id", {
    slug: "demo",
    featureId: "f1",
    kind: "evidence",
    outcome: "passing",
    checkId: "test",
    summary: "tests pass",
    sessionId: "s1",
  });

  await tool.execute("id", {
    slug: "demo",
    featureId: "f1",
    kind: "review",
    outcome: "passing",
    summary: "independent review",
    sessionId: "s1",
  });

  assert.equal(readPlan(root, "demo")?.features[0].state, "passing");
});

test("passing review without coverage is rejected", async () => {
  const root = tempProject();
  const plan = makePlan({
    risk: "moderate",
    features: [
      {
        id: "f1",
        behavior: "demo",
        verification: "test",
        risk: "moderate",
        state: "active",
        tasks: [{ id: "f1-t1", files: ["src/a.ts"], state: "done" }],
      },
    ],
  });
  writeDraft(root, "demo", plan);
  const tool = toolsFor(root);

  await assert.rejects(
    tool.execute("id", {
      slug: "demo",
      featureId: "f1",
      kind: "review",
      outcome: "passing",
      summary: "no evidence",
      sessionId: "s1",
    }),
    /requires two distinct current passing checks/,
  );
});
