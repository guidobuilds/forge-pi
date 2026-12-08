import assert from "node:assert/strict";
import test from "node:test";

import { approvalPlanHash, isApprovalCurrent, writeApproval } from "../src/state/approval.js";
import { readDraft, resolveSlug, writeDraft } from "../src/state/store.js";
import { registerApproveTool } from "../src/tools/approve.js";
import { makePlan } from "./helpers/plan.js";
import { tempProject } from "./helpers/temp-project.js";

test("verbal approval records the current plan hash", async () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);

  assert.equal(isApprovalCurrent(root, "demo", plan), false);

  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerApproveTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool),
      registerCommand: () => undefined,
    } as never,
    root,
  );

  const tool = tools.find((item) => item.name === "forge_approve");
  assert.ok(tool);
  const result = (await tool.execute("id", { note: "user said yes" })) as {
    content: Array<{ type: string; text: string }>;
    details: { status: string; planHash: string };
  };

  assert.ok(Array.isArray(result.content));
  assert.equal(result.details.status, "approved");
  assert.equal(result.details.planHash, approvalPlanHash(plan));
  assert.equal(isApprovalCurrent(root, "demo", plan), true);
  assert.equal(resolveSlug(root), "demo");
});

test("editing the plan invalidates approval", () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });

  plan.features[0].verification = "different verification";
  writeDraft(root, "demo", plan);

  assert.equal(isApprovalCurrent(root, "demo", plan), false);
  assert.notEqual(approvalPlanHash(makePlan()), approvalPlanHash(plan));
});

test("approval tool rejects a missing plan", async () => {
  const root = tempProject();
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerApproveTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => tools.push(tool),
      registerCommand: () => undefined,
    } as never,
    root,
  );

  const tool = tools.find((item) => item.name === "forge_approve");
  assert.ok(tool);
  await assert.rejects(tool.execute("id", { slug: "missing" }), /No managed plan/);
});
