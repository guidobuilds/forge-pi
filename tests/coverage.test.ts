import assert from "node:assert/strict";
import test from "node:test";

import { evaluateCoverage } from "../src/policy/coverage.js";

const check = (sessionId: string, checkId: string) => ({
  sessionId,
  checkId,
  outcome: "passing" as const,
  stale: false,
});

test("low requires one current check", () => {
  assert.equal(evaluateCoverage("low", []).ok, false);
  assert.equal(evaluateCoverage("low", [check("s1", "c1")]).ok, true);
});

test("moderate requires two current checks", () => {
  assert.equal(evaluateCoverage("moderate", [check("s1", "c1")]).ok, false);
  assert.equal(evaluateCoverage("moderate", [check("s1", "c1"), check("s1", "c2")]).ok, true);
});

test("high requires two independent sessions", () => {
  assert.equal(evaluateCoverage("high", [check("s1", "c1"), check("s1", "c2")]).ok, false);
  assert.equal(evaluateCoverage("high", [check("s1", "c1"), check("s2", "c2")]).ok, true);
});

test("stale checks do not count", () => {
  assert.equal(evaluateCoverage("low", [{ ...check("s1", "c1"), stale: true }]).ok, false);
});
