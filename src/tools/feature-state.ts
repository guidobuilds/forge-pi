import { Type } from "typebox";

import { readPlan, writePlan } from "../state/store.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

const FEATURE_STATES = ["not_started", "active", "blocked", "passing"] as const;

export function registerFeatureStateTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_feature_state",
    description: "Update a feature state through the mediated ledger. passing is reserved for forge_adversary_record.",
    parameters: Type.Object({
      slug: Type.String(),
      featureId: Type.String(),
      state: Type.String(),
    }),
    execute: async (_id, params) => {
      const input = params as { slug: string; featureId: string; state: string };
      if (!FEATURE_STATES.includes(input.state as (typeof FEATURE_STATES)[number])) {
        throw new Error(`Invalid feature state "${input.state}"`);
      }
      if (input.state === "passing") {
        throw new Error("passing is admitted only by forge_adversary_record review.passing");
      }
      const plan = readPlan(root, input.slug);
      if (!plan) throw new Error(`No managed plan found for "${input.slug}"`);
      const feature = plan.features.find((item) => item.id === input.featureId);
      if (!feature) throw new Error(`Unknown feature "${input.featureId}"`);
      feature.state = input.state;
      writePlan(root, input.slug, plan);
      return toolResult(
        { status: "updated", slug: input.slug, featureId: feature.id, state: feature.state },
        `Updated ${feature.id} to ${feature.state}.`,
      );
    },
  });
}
