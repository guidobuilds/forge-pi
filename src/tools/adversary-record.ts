import { Type } from "typebox";

import { evaluateCoverage } from "../policy/coverage.js";
import type { Risk } from "../policy/risk.js";
import { readAdversaryRecords, writeAdversaryRecord } from "../state/records.js";
import { readPlan, writePlan } from "../state/store.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerAdversaryRecordTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_adversary_record",
    description: "Record adversary findings, evidence or a review. Only a passing review with current coverage can mark a feature passing.",
    parameters: Type.Object({
      slug: Type.String(),
      featureId: Type.String(),
      kind: Type.String(),
      outcome: Type.Optional(Type.String()),
      checkId: Type.Optional(Type.String()),
      summary: Type.String(),
      sessionId: Type.Optional(Type.String()),
    }),
    execute: async (_id, params) => {
      const input = params as {
        slug: string;
        featureId: string;
        kind: "finding" | "request" | "evidence" | "review";
        outcome?: "passing" | "failed" | "inconclusive";
        checkId?: string;
        summary: string;
        sessionId?: string;
      };
      if (!["finding", "request", "evidence", "review"].includes(input.kind)) {
        throw new Error("kind must be finding, request, evidence or review");
      }
      const plan = readPlan(root, input.slug);
      if (!plan) throw new Error(`No managed plan found for "${input.slug}"`);
      const feature = plan.features.find((item) => item.id === input.featureId);
      if (!feature) throw new Error(`Unknown feature "${input.featureId}"`);

      const sessionId = input.sessionId ?? process.env.FORGE_PI_SESSION ?? String(process.pid);
      const record = writeAdversaryRecord(root, input.slug, {
        featureId: input.featureId,
        kind: input.kind,
        outcome: input.outcome,
        checkId: input.checkId,
        summary: input.summary,
        sessionId,
      });

      if (input.kind === "review" && input.outcome === "passing") {
        const risk = (feature.risk ?? plan.risk ?? "high") as Risk;
        const records = readAdversaryRecords(root, input.slug);
        const checks = records
          .filter((item) => item.kind === "evidence" && item.outcome)
          .map((item) => ({
            checkId: item.checkId ?? item.id,
            outcome: item.outcome ?? "inconclusive",
            sessionId: item.sessionId,
            stale: false,
          }));
        const coverage = evaluateCoverage(risk, checks);
        if (!coverage.ok) {
          throw new Error(`[forge:adversary] ${coverage.reason}`);
        }
        feature.state = "passing";
        writePlan(root, input.slug, plan);
      }

      return toolResult(
        { status: "recorded", record, featureState: feature.state },
        `Recorded ${input.kind} for ${input.featureId}${input.outcome ? ` (${input.outcome})` : ""}. Feature state: ${feature.state}.`,
      );
    },
  });
}
