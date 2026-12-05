import type { Approval } from "../state/approval.js";
import type { ManagedPlan } from "../state/store.js";
import { featureForFile, plannedFiles } from "./plan.js";
import { classifyRisk, isDelivery, isDestructive } from "./risk.js";

export interface DecideInput {
  toolName: string;
  input: Record<string, unknown>;
  role: string;
  root: string;
  slug: string;
  plan: ManagedPlan | null;
  approval: Approval | null;
  approvalCurrent: boolean;
}

export interface Decision {
  block: boolean;
  reason?: string;
}

const MEDIATED_TOOLS = new Set([
  "forge_approve",
  "forge_planner_draft",
  "forge_adversary_record",
  "forge_task_state",
  "forge_feature_state",
  "forge_evidence",
  "forge_status",
  "forge_dispatch",
  "forge_ask_user",
  "forge_list_agents",
  "forge_use",
]);

const MUTATING_TOOLS = new Set(["write", "edit", "patch", "multiedit"]);
const READ_ONLY_ROLES = new Set(["forge-seeker", "forge-planner"]);
const NO_EDIT_ROLES = new Set(["forge-adversary"]);

function pathFrom(input: Record<string, unknown>): string {
  return String(input.path ?? input.file_path ?? input.filePath ?? input.file ?? "");
}

function commandFrom(input: Record<string, unknown>): string {
  return String(input.command ?? input.cmd ?? "");
}

export function decideTool(input: DecideInput): Decision {
  const { toolName, role } = input;

  if (MEDIATED_TOOLS.has(toolName)) return { block: false };
  if (role === "forge" && (MUTATING_TOOLS.has(toolName) || toolName === "bash")) {
    return { block: true, reason: "[forge:role] The orchestrator cannot edit or execute inline" };
  }
  if (READ_ONLY_ROLES.has(role) && (MUTATING_TOOLS.has(toolName) || toolName === "bash")) {
    return { block: true, reason: `[forge:role] ${role} is read-only` };
  }
  if (NO_EDIT_ROLES.has(role) && MUTATING_TOOLS.has(toolName)) {
    return { block: true, reason: `[forge:role] ${role} cannot edit implementation files` };
  }

  if (MUTATING_TOOLS.has(toolName)) {
    const target = pathFrom(input.input);
    if (!target) return { block: true, reason: "[forge:scope] Cannot determine the target path" };
    if (target.includes(".forge/") || target.startsWith(".forge")) {
      return { block: true, reason: "[forge:ledger] Direct writes to .forge are not allowed; use a mediated Forge tool" };
    }
    if (!input.approvalCurrent) {
      return {
        block: true,
        reason: "[forge:approval] Plan not approved. Ask the user for verbal approval, then call forge_approve.",
      };
    }
    if (!input.plan) {
      return { block: true, reason: "[forge:scope] No managed plan is active" };
    }
    const allowed = plannedFiles(input.plan);
    const targetNormalized = target.replaceAll("\\", "/").replace(/^\.\//, "");
    if (allowed.size > 0) {
      const feature = featureForFile(input.plan, target);
      if (!feature) {
        return {
          block: true,
          reason: `[forge:scope] ${target} is outside the planned tasks[].files`,
        };
      }
    }
    if (classifyRisk(target) === "high" && input.plan.risk !== "high") {
      return { block: true, reason: `[forge:risk] ${target} is a critical path and the plan is not high risk` };
    }
    return { block: false };
  }

  if (toolName === "bash") {
    const command = commandFrom(input.input);
    if (isDestructive(command)) {
      return { block: true, reason: "[forge:risk] Destructive shell command blocked" };
    }
    if (isDelivery(command) && !input.approvalCurrent) {
      return {
        block: true,
        reason: "[forge:approval] Delivery commands require a current plan approval",
      };
    }
    return { block: false };
  }

  return { block: false };
}
