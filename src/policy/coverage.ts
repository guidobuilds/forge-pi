import type { Risk } from "./risk.js";

export interface CoverageCheck {
  checkId: string;
  outcome: "passing" | "failed" | "inconclusive";
  sessionId: string;
  stale?: boolean;
}

export interface CoverageResult {
  ok: boolean;
  reason: string;
}

export function evaluateCoverage(risk: Risk, checks: CoverageCheck[]): CoverageResult {
  const current = checks.filter((check) => check.outcome === "passing" && !check.stale);

  if (risk === "low") {
    return current.length >= 1
      ? { ok: true, reason: "low risk: one current passing check" }
      : { ok: false, reason: "low risk requires one current passing check" };
  }

  if (risk === "moderate") {
    return current.length >= 2
      ? { ok: true, reason: "moderate risk: two current passing checks" }
      : { ok: false, reason: "moderate risk requires two distinct current passing checks" };
  }

  const sessions = new Set(current.map((check) => check.sessionId));
  return current.length >= 2 && sessions.size >= 2
    ? { ok: true, reason: "high risk: two independent current passing checks" }
    : { ok: false, reason: "high risk requires two independent Adversary sessions with current passing checks" };
}
