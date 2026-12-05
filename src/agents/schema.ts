export type AgentScope = "builtin" | "user" | "project" | "pi";
export type AgentRole =
  | "orchestrator"
  | "worker"
  | "planner"
  | "seeker"
  | "adversary"
  | "custom";

export const RESERVED_AGENT_NAMES = [
  "forge",
  "forge-worker",
  "forge-planner",
  "forge-seeker",
  "forge-adversary",
] as const;

export const RESERVED = new Set<string>(RESERVED_AGENT_NAMES);

export interface AgentDefinition {
  name: string;
  description: string;
  role: AgentRole;
  tools: string[];
  excludeTools: string[];
  model: string;
  thinking: string;
  canDelegate: boolean;
  outputContract: string;
  instructions: string;
  filePath: string;
  scope: AgentScope;
  extends?: string;
}

export function validateAgentDefinition(
  definition: AgentDefinition,
  options: { allowReservedOverride?: boolean } = {},
): void {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(definition.name)) {
    throw new Error(
      `Invalid agent name "${definition.name}" in ${definition.filePath}: use lowercase letters, digits and hyphens`,
    );
  }

  const overlap = definition.tools.filter((tool) => definition.excludeTools.includes(tool));
  if (overlap.length > 0) {
    throw new Error(
      `Agent "${definition.name}" in ${definition.filePath} both allows and excludes: ${overlap.join(", ")}`,
    );
  }

  if (
    definition.scope !== "builtin" &&
    RESERVED.has(definition.name) &&
    !definition.extends &&
    !options.allowReservedOverride
  ) {
    throw new Error(
      `Reserved agent name "${definition.name}" in ${definition.filePath} must declare an extends target`,
    );
  }
}
