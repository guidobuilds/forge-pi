import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { readJson, recordsDir, writeJson } from "./store.js";

export interface AdversaryRecord {
  schemaVersion: 1;
  id: string;
  slug: string;
  featureId: string;
  kind: "finding" | "request" | "evidence" | "review";
  outcome?: "passing" | "failed" | "inconclusive";
  checkId?: string;
  summary: string;
  sessionId: string;
  createdAt: string;
}

export function writeAdversaryRecord(
  root: string,
  slug: string,
  record: Omit<AdversaryRecord, "schemaVersion" | "id" | "slug" | "createdAt">,
): AdversaryRecord {
  const full: AdversaryRecord = {
    schemaVersion: 1,
    id: randomUUID().replaceAll("-", "").slice(0, 16),
    slug,
    createdAt: new Date().toISOString(),
    ...record,
  };
  writeJson(join(recordsDir(root, slug), `${full.id}.json`), full);
  return full;
}

export function readAdversaryRecords(root: string, slug: string): AdversaryRecord[] {
  const dir = recordsDir(root, slug);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<AdversaryRecord>(join(dir, file)))
    .filter((record): record is AdversaryRecord => Boolean(record));
}

export function checkIdFor(check: string): string {
  return createHash("sha256").update(check).digest("hex").slice(0, 16);
}
