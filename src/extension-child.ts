import { registerChildPolicy } from "./policy/hooks.js";
import type { ForgeExtensionApi } from "./extension.js";
import { registerAdversaryRecordTool } from "./tools/adversary-record.js";
import { registerEvidenceTool } from "./tools/evidence.js";
import { registerFeatureStateTool } from "./tools/feature-state.js";
import { registerPlannerDraftTool } from "./tools/planner-draft.js";
import { registerTaskStateTool } from "./tools/task-state.js";

export function registerChildExtension(pi: ForgeExtensionApi): void {
  const root = process.env.FORGE_PI_ROOT ?? process.cwd();
  const role = process.env.FORGE_PI_AGENT ?? "custom";

  registerChildPolicy(pi, { root, role });

  if (role === "forge-planner") {
    registerPlannerDraftTool(pi, root);
  }
  if (role === "forge-adversary") {
    registerAdversaryRecordTool(pi, root);
    registerEvidenceTool(pi, root);
  }
  if (role === "forge-worker") {
    registerTaskStateTool(pi, root);
    registerFeatureStateTool(pi, root);
    registerEvidenceTool(pi, root);
  }
}
