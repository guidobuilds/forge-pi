import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ORCHESTRATOR_SELECTION } from "../agents/defaults.js";

export const AGENT_NAMES = [
  "forge",
  "forge-worker",
  "forge-planner",
  "forge-seeker",
  "forge-adversary",
] as const;

export type AgentName = (typeof AGENT_NAMES)[number];

interface RoleMeta {
  description: string;
  role: string;
  tools: string[];
  excludeTools: string[];
  model: string;
  thinking: string;
  canDelegate: boolean;
  outputContract: string;
}

const ROLE_META: Record<AgentName, RoleMeta> = {
  forge: {
    description: "Forge orchestrator: routes work, asks the user, and never executes inline",
    role: "orchestrator",
    tools: [
      "forge_dispatch",
      "forge_status",
      "forge_use",
      "forge_approve",
      "forge_ask_user",
      "forge_list_agents",
      "forge_doctor",
    ],
    excludeTools: ["read", "write", "edit", "bash", "grep", "glob", "webfetch", "websearch"],
    model: ORCHESTRATOR_SELECTION.model,
    thinking: ORCHESTRATOR_SELECTION.thinking,
    canDelegate: true,
    outputContract: "forge-orchestrator",
  },
  "forge-worker": {
    description: "Forge worker for inspect, design, plan, build, operate and verify work",
    role: "worker",
    tools: [
      "read",
      "write",
      "edit",
      "bash",
      "grep",
      "glob",
      "webfetch",
      "websearch",
      "mcp__*",
      "forge_task_state",
      "forge_feature_state",
      "forge_evidence",
    ],
    excludeTools: [],
    model: "inherit",
    thinking: "medium",
    canDelegate: false,
    outputContract: "forge-worker-contract",
  },
  "forge-planner": {
    description: "Forge planner: produces the managed plan and feature list",
    role: "planner",
    tools: ["read", "grep", "glob", "forge_planner_draft"],
    excludeTools: ["write", "edit", "bash"],
    model: "inherit",
    thinking: "high",
    canDelegate: false,
    outputContract: "forge-plan",
  },
  "forge-seeker": {
    description: "Forge seeker: read-only evidence collection and repo mapping",
    role: "seeker",
    tools: ["read", "grep", "glob", "webfetch", "websearch", "mcp__*"],
    excludeTools: ["write", "edit", "bash"],
    model: "inherit",
    thinking: "low",
    canDelegate: false,
    outputContract: "forge-evidence",
  },
  "forge-adversary": {
    description: "Forge adversary: independent verification and Definition-of-Done gate",
    role: "adversary",
    tools: ["read", "grep", "glob", "bash", "forge_adversary_record", "forge_evidence"],
    excludeTools: ["write", "edit"],
    model: "inherit",
    thinking: "high",
    canDelegate: false,
    outputContract: "forge-adversary-review",
  },
};

export function applyPiOverrides(body: string): string {
  return body
    .replaceAll("OpenCode", "Pi")
    .replaceAll("opencode", "pi")
    .replaceAll("only `question` and `subagent`", "only the Forge orchestration tools")
    .replaceAll("`question` and `subagent`", "the Forge orchestration tools")
    .replaceAll("with the `subagent` tool", "with `forge_dispatch`")
    .replaceAll("`task` or `subagent`", "`forge_dispatch`")
    .replace(
      "The planner writes managed drafts with `forge_planner_draft`; the human approves the exact draft by running `/forge:approve <slug>`. You cannot call that command as a tool and must not treat model text or a repo marker as approval.",
      "The planner writes managed drafts with `forge_planner_draft`; the human approves the exact draft verbally in chat and you record it with `forge_approve`. `/forge:approve <slug>` remains an optional alias. Never treat model text or a repo marker as approval.",
    )
    .replace(
      "ask the human to run `/forge:approve <slug>` before the worker edits",
      "ask the human to approve the draft verbally and call `forge_approve` before the worker edits",
    )
    .replace(/this Pi root is not granted a skill-loading tool/g, "this Pi root is not granted a skill-loading tool")
    .trimEnd()
    .concat("\n");
}

export function renderAgent(name: AgentName, root: string = process.cwd()): string {
  const bodyPath = join(root, "vendor", "forge-artifacts", name, `${name}.body.md`);
  const body = readFileSync(bodyPath, "utf8");
  const meta = ROLE_META[name];
  const frontmatter = [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(meta.description)}`,
    `role: ${JSON.stringify(meta.role)}`,
    `tools: [${meta.tools.map((tool) => JSON.stringify(tool)).join(", ")}]`,
    `excludeTools: [${meta.excludeTools.map((tool) => JSON.stringify(tool)).join(", ")}]`,
    `model: ${JSON.stringify(meta.model)}`,
    `thinking: ${JSON.stringify(meta.thinking)}`,
    `canDelegate: ${meta.canDelegate}`,
    `outputContract: ${JSON.stringify(meta.outputContract)}`,
    "---",
    "",
  ].join("\n");

  return `${frontmatter}${applyPiOverrides(body)}`;
}
