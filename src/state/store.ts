import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface PlanTask {
  id: string;
  title?: string;
  workType?: string;
  files: string[];
  expectedOutcome?: string;
  validation?: string;
  state?: string;
  notes?: string | null;
  [key: string]: unknown;
}

export interface PlanFeature {
  id: string;
  title?: string;
  behavior?: string;
  verification?: string;
  risk?: "low" | "moderate" | "high";
  state?: string;
  evidence?: unknown;
  dependencies?: string[];
  tasks: PlanTask[];
  [key: string]: unknown;
}

export interface ManagedPlan {
  schemaVersion: number;
  slug: string;
  goal: string;
  impact?: string;
  entities?: string[];
  integrations?: string[];
  architectureDelta?: unknown;
  risk?: string;
  validationMode?: string;
  updatedAt?: string;
  features: PlanFeature[];
  [key: string]: unknown;
}

export function stateRoot(root: string, slug: string): string {
  return join(root, ".forge", slug);
}

export function planPath(root: string, slug: string): string {
  return join(stateRoot(root, slug), "feature-list.json");
}

export function draftPath(root: string, slug: string): string {
  return join(stateRoot(root, slug), "draft", "feature-list.json");
}

export function approvalPath(root: string, slug: string): string {
  return join(stateRoot(root, slug), "approval.json");
}

export function recordsDir(root: string, slug: string): string {
  return join(stateRoot(root, slug), "adversary", "records");
}

export function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (error) {
    throw new Error(`Invalid JSON at ${path}: ${(error as Error).message}`);
  }
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temp, path);
}

export function readPlan(root: string, slug: string): ManagedPlan | null {
  return readJson<ManagedPlan>(planPath(root, slug)) ?? readJson<ManagedPlan>(draftPath(root, slug));
}

export function readDraft(root: string, slug: string): ManagedPlan | null {
  return readJson<ManagedPlan>(draftPath(root, slug));
}

export function writePlan(root: string, slug: string, plan: ManagedPlan): void {
  writeJson(planPath(root, slug), plan);
}

export function writeDraft(root: string, slug: string, plan: ManagedPlan): void {
  writeJson(draftPath(root, slug), plan);
}

export function setActiveSlug(root: string, slug: string): void {
  mkdirSync(join(root, ".forge"), { recursive: true });
  writeFileSync(join(root, ".forge", "active-slug"), `${slug}\n`);
}

export function resolveSlug(root: string): string {
  const activePath = join(root, ".forge", "active-slug");
  if (existsSync(activePath)) {
    const active = readFileSync(activePath, "utf8").trim();
    if (active) return active;
  }

  const forgeDir = join(root, ".forge");
  if (!existsSync(forgeDir)) return "default";

  for (const entry of readdirSync(forgeDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const slug = entry.name;
    if (existsSync(planPath(root, slug)) || existsSync(draftPath(root, slug))) {
      return slug;
    }
  }

  return "default";
}
