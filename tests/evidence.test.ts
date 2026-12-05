import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import { checkEvidence, runEvidence } from "../src/evidence/bridge.js";
import { tempProject } from "./helpers/temp-project.js";

const stub = join(process.cwd(), "tests", "fixtures", "fake-forge-ai.mjs");

test("runEvidence returns a passing receipt", async () => {
  const root = tempProject();
  const result = await runEvidence({
    root,
    slug: "demo",
    checkId: "test",
    requirement: "npm test",
    argv: ["npm", "test"],
    command: process.execPath,
    argsPrefix: [stub],
    env: { ...process.env, FAKE_EVIDENCE_STATE: "passed" },
  });

  assert.equal(result.state, "passed");
  assert.equal(result.receiptPath, ".forge/evidence/demo/test/receipt.json");
  assert.equal(result.exitCode, 0);
});

test("checkEvidence maps stale and failed states", async () => {
  const root = tempProject();
  const stale = await checkEvidence({
    root,
    slug: "demo",
    checkId: "test",
    command: process.execPath,
    argsPrefix: [stub],
    env: { ...process.env, FAKE_EVIDENCE_STATE: "stale" },
  });
  assert.equal(stale.state, "stale");

  const failed = await runEvidence({
    root,
    slug: "demo",
    checkId: "test",
    requirement: "npm test",
    argv: ["npm", "test"],
    command: process.execPath,
    argsPrefix: [stub],
    env: { ...process.env, FAKE_EVIDENCE_STATE: "failed" },
  });
  assert.equal(failed.state, "failed");
  assert.equal(failed.exitCode, 1);
});
