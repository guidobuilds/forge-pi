import { Type } from "typebox";

import { readPlan, writePlan } from "../state/store.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

const TASK_STATES = ["not_started", "active", "done", "blocked"] as const;

export function registerTaskStateTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_task_state",
    description: "Update a task state through the mediated ledger. Workers cannot mark features passing.",
    parameters: Type.Object({
      slug: Type.String(),
      featureId: Type.String(),
      taskId: Type.String(),
      state: Type.String(),
    }),
    execute: async (_id, params) => {
      const input = params as { slug: string; featureId: string; taskId: string; state: string };
      if (!TASK_STATES.includes(input.state as (typeof TASK_STATES)[number])) {
        throw new Error(`Invalid task state "${input.state}"`);
      }
      const plan = readPlan(root, input.slug);
      if (!plan) throw new Error(`No managed plan found for "${input.slug}"`);
      const feature = plan.features.find((item) => item.id === input.featureId);
      if (!feature) throw new Error(`Unknown feature "${input.featureId}"`);
      const task = feature.tasks.find((item) => item.id === input.taskId);
      if (!task) throw new Error(`Unknown task "${input.taskId}"`);
      task.state = input.state;
      writePlan(root, input.slug, plan);
      return toolResult(
        { status: "updated", slug: input.slug, featureId: feature.id, taskId: task.id, state: task.state },
        `Marked ${task.id} as ${task.state}.`,
      );
    },
  });
}
