import { Type } from "typebox";

import { readDraft, readPlan, resolveSlug, setActiveSlug } from "../state/store.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerUseTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_use",
    description: "Select the active managed plan slug for this project.",
    parameters: Type.Object({ slug: Type.String() }),
    execute: async (_id, params) => {
      const input = params as { slug: string };
      if (!readDraft(root, input.slug) && !readPlan(root, input.slug)) {
        throw new Error(`No managed plan found for "${input.slug}"`);
      }
      setActiveSlug(root, input.slug);
      return toolResult(
        { status: "active", slug: input.slug, active: resolveSlug(root) },
        `Active plan: ${resolveSlug(root)}.`,
      );
    },
  });
}
