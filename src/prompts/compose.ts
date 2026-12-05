import { readFileSync } from "node:fs";
import { join } from "node:path";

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
    tools: ["forge_dispatch", "forge_status", "forge_use", "forge_ask_user"],
    excludeTools: ["read", "write", "edit", "bash", "grep", "glob", "webfetch", "websearch"],
    model: "inherit",
    thinking: "high",
    canDelegate: true,
    outputContract: "forge-orchestrator",
  },
  "forge-worker": {
    description: "Forge worker for inspect, design, plan, build, operate and verify work",
    role: "worker",
    tools: ["read", "write", "edit", "bash", "grep", "glob", "webfetch", "websearch", "mcp__*"],
    excludeTools: [],
    model: "inherit",
    thinking: "medium",
    canDelegate: false,
    outputContract: "forge-worker-contract",
  },
  "forge-planner": {
    description: "Forge planner: produces the managed plan and feature list",
    role: "planner",
    tools: ["read", "grep", "glob"],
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
    tools: ["read", "grep", "glob", "bash"],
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
    .replaceAll("only `question` and `subagent`", "only `forge_ask_user` and `forge_dispatch`")
    .replaceAll("`question` and `subagent`", "`forge_ask_user` and `forge_dispatch`")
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
