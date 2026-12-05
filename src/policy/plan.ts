import { createHash } from "node:crypto";
import { normalize, sep } from "node:path";

import type { ManagedPlan, PlanFeature } from "../state/store.js";

export function normalizePlan(plan: ManagedPlan): unknown {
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

export function planHash(plan: ManagedPlan): string {
  return createHash("sha256").update(JSON.stringify(normalizePlan(plan))).digest("hex");
}

export function validateManagedPlan(plan: unknown): asserts plan is ManagedPlan {
  if (!plan || typeof plan !== "object") throw new Error("Managed plan must be an object");
  const candidate = plan as Partial<ManagedPlan>;
  if (candidate.schemaVersion !== 1) throw new Error("Managed plan requires schemaVersion 1");
  if (!candidate.slug || typeof candidate.slug !== "string") throw new Error("Managed plan requires slug");
  if (!candidate.goal || typeof candidate.goal !== "string") throw new Error("Managed plan requires goal");
  if (!candidate.impact || typeof candidate.impact !== "string") throw new Error("Managed plan requires impact");
  if (!Array.isArray(candidate.entities)) throw new Error("Managed plan requires entities[]");
  if (!Array.isArray(candidate.integrations)) throw new Error("Managed plan requires integrations[]");
  if (candidate.architectureDelta === undefined) throw new Error("Managed plan requires architectureDelta");
  if (!candidate.risk || !["low", "moderate", "high"].includes(candidate.risk)) {
    throw new Error("Managed plan requires risk low|moderate|high");
  }
  if (!candidate.validationMode || !["runtime", "static-only"].includes(candidate.validationMode)) {
    throw new Error("Managed plan requires validationMode runtime|static-only");
  }
  if (!Array.isArray(candidate.features)) throw new Error("Managed plan requires features[]");
}

function normalizeRelative(file: string): string {
  return normalize(file).replaceAll(sep, "/").replace(/^\.\//, "");
}

export function plannedFiles(plan: ManagedPlan): Set<string> {
  const files = new Set<string>();
  for (const feature of plan.features) {
    for (const task of feature.tasks ?? []) {
      for (const file of task.files ?? []) {
        files.add(normalizeRelative(file));
      }
    }
  }
  return files;
}

export function featureForFile(plan: ManagedPlan, file: string): PlanFeature | undefined {
  const target = normalizeRelative(file);
  return plan.features.find((feature) =>
    (feature.tasks ?? []).some((task) =>
      (task.files ?? []).some((planned) => {
        const normalized = normalizeRelative(planned);
        return target === normalized || target.startsWith(`${normalized}/`);
      }),
    ),
  );
}
