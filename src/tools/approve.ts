import { Type } from "typebox";

import { writeApproval } from "../state/approval.js";
import { readDraft, readPlan, resolveSlug } from "../state/store.js";
import { validateManagedPlan } from "../policy/plan.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerApproveTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_approve",
    description:
      "Record the user's verbal approval for the current managed plan. Call this ONLY after the user explicitly approves in chat; no slash command is required.",
    parameters: Type.Object({
      slug: Type.Optional(Type.String()),
      note: Type.Optional(Type.String()),
    }),
    execute: async (_id, params) => {
      const input = params as { slug?: string; note?: string };
      const slug = input.slug || resolveSlug(root);
      const plan = readDraft(root, slug) ?? readPlan(root, slug);
      if (!plan) throw new Error(`No managed plan found for "${slug}". Create one with forge_planner_draft first.`);
      validateManagedPlan(plan);
      const approval = writeApproval(root, slug, plan, {
        approvedBy: "user-verbal",
        note: input.note ?? "User approved the plan verbally in chat.",
      });
      return toolResult(
        { status: "approved", ...approval },
        `Approved ${slug} at ${approval.planHash.slice(0, 8)}.`,
      );
    },
  });

  pi.registerCommand("forge:approve", {
    description: "Optional alias: record approval for the current managed plan",
    handler: async (args, ctx) => {
      const slug = args.trim() || resolveSlug(root);
      const plan = readDraft(root, slug) ?? readPlan(root, slug);
      if (!plan) throw new Error(`No managed plan found for "${slug}"`);
      validateManagedPlan(plan);
      const approval = writeApproval(root, slug, plan, {
        approvedBy: "user",
        note: "Approved via /forge:approve",
      });
      ctx.ui?.notify?.(`Approved ${slug} @ ${approval.planHash.slice(0, 8)}`);
    },
  });
}
