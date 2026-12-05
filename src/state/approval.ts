import { createHash } from "node:crypto";

import { approvalPath, readJson, writeJson, type ManagedPlan } from "./store.js";

export interface Approval {
  schemaVersion: 1;
  slug: string;
  planHash: string;
  approvedAt: string;
  approvedBy: string;
  note?: string;
}

export function canonicalPlan(plan: ManagedPlan): unknown {
  const copy = JSON.parse(JSON.stringify(plan)) as ManagedPlan;
  delete copy.updatedAt;
  for (const feature of copy.features) {
    delete feature.state;
    delete feature.evidence;
    for (const task of feature.tasks) {
      delete task.state;
      delete task.notes;
    }
  }
  return copy;
}

export function approvalPlanHash(plan: ManagedPlan): string {
  return createHash("sha256").update(JSON.stringify(canonicalPlan(plan))).digest("hex");
}

export function readApproval(root: string, slug: string): Approval | null {
  return readJson<Approval>(approvalPath(root, slug));
}

export function writeApproval(
  root: string,
  slug: string,
  plan: ManagedPlan,
  options: { approvedBy: string; note?: string },
): Approval {
  const approval: Approval = {
    schemaVersion: 1,
    slug,
    planHash: approvalPlanHash(plan),
    approvedAt: new Date().toISOString(),
    approvedBy: options.approvedBy,
    note: options.note,
  };
  writeJson(approvalPath(root, slug), approval);
  return approval;
}

export function isApprovalCurrent(root: string, slug: string, plan: ManagedPlan): boolean {
  const approval = readApproval(root, slug);
  return Boolean(approval && approval.planHash === approvalPlanHash(plan));
}
