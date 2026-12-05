import assert from "node:assert/strict";
import test from "node:test";

import { decideTool } from "../src/policy/decide.js";
import { isApprovalCurrent, writeApproval } from "../src/state/approval.js";
import { writeDraft } from "../src/state/store.js";
import { makePlan } from "./helpers/plan.js";
import { tempProject } from "./helpers/temp-project.js";

function context(root: string, plan = makePlan()) {
  writeDraft(root, "demo", plan);
  const current = isApprovalCurrent(root, "demo", plan);
  return {
    root,
    slug: "demo",
    plan,
    approval: current ? { schemaVersion: 1 as const, slug: "demo", planHash: "", approvedAt: "", approvedBy: "user" } : null,
    approvalCurrent: current,
  };
}

test("worker writes are blocked before approval", () => {
  const root = tempProject();
  const ctx = context(root);
  const decision = decideTool({
    toolName: "write",
    input: { path: "src/a.ts" },
    role: "forge-worker",
    ...ctx,
  });

  assert.equal(decision.block, true);
  assert.match(decision.reason ?? "", /approval/i);
});

test("approved in-scope worker writes are allowed", () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });
  const ctx = context(root, plan);

  const decision = decideTool({
    toolName: "write",
    input: { path: "src/a.ts" },
    role: "forge-worker",
    ...ctx,
  });

  assert.equal(decision.block, false);
});

test("out-of-scope writes are blocked", () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });

  const decision = decideTool({
    toolName: "edit",
    input: { path: "src/other.ts" },
    role: "forge-worker",
    ...context(root, plan),
  });

  assert.equal(decision.block, true);
  assert.match(decision.reason ?? "", /outside the planned/);
});

test("read-only and adversary roles cannot mutate", () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });

  for (const role of ["forge-seeker", "forge-planner"]) {
    const decision = decideTool({
      toolName: "write",
      input: { path: "src/a.ts" },
      role,
      ...context(root, plan),
    });
    assert.equal(decision.block, true);
    assert.match(decision.reason ?? "", /read-only/);
  }

  const adversary = decideTool({
    toolName: "edit",
    input: { path: "src/a.ts" },
    role: "forge-adversary",
    ...context(root, plan),
  });
  assert.equal(adversary.block, true);
});

test("destructive shell is blocked and ledger writes are forbidden", () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });

  const destructive = decideTool({
    toolName: "bash",
    input: { command: "rm -rf /" },
    role: "forge-worker",
    ...context(root, plan),
  });
  assert.equal(destructive.block, true);

  const ledger = decideTool({
    toolName: "write",
    input: { path: ".forge/demo/feature-list.json" },
    role: "forge-worker",
    ...context(root, plan),
  });
  assert.equal(ledger.block, true);
  assert.match(ledger.reason ?? "", /ledger/);
});

test("critical paths require a high-risk plan", () => {
  const root = tempProject();
  const plan = makePlan({
    features: [
      {
        id: "f1",
        behavior: "auth",
        verification: "test",
        risk: "moderate",
        state: "not_started",
        tasks: [{ id: "f1-t1", files: ["src/auth/login.ts"], state: "not_started" }],
      },
    ],
  });
  writeDraft(root, "demo", plan);
  writeApproval(root, "demo", plan, { approvedBy: "user-verbal" });

  const decision = decideTool({
    toolName: "write",
    input: { path: "src/auth/login.ts" },
    role: "forge-worker",
    ...context(root, plan),
  });

  assert.equal(decision.block, true);
  assert.match(decision.reason ?? "", /critical path/);
});
