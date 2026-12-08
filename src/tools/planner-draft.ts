import { Type } from "typebox";

import { planHash, validateManagedPlan } from "../policy/plan.js";
import { draftPath, setActiveSlug, writeDraft, type ManagedPlan } from "../state/store.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerPlannerDraftTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_planner_draft",
    description: "Write or replace the managed plan draft. Planner only.",
    parameters: Type.Object({
      slug: Type.String(),
      plan: Type.Any(),
    }),
    execute: async (_id, params) => {
      const input = params as { slug: string; plan: unknown };
      validateManagedPlan(input.plan);
      const plan = input.plan as ManagedPlan;
      if (plan.slug !== input.slug) {
        throw new Error(`Plan slug "${plan.slug}" does not match requested slug "${input.slug}"`);
      }
      writeDraft(root, input.slug, plan);
      setActiveSlug(root, input.slug);
      return toolResult(
        {
          status: "drafted",
          slug: input.slug,
          planHash: planHash(plan),
          path: draftPath(root, input.slug),
        },
        `Drafted ${input.slug} at ${planHash(plan).slice(0, 8)}.`,
      );
    },
  });
}
