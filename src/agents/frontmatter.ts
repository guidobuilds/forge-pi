import { readFileSync } from "node:fs";
import { parse } from "yaml";

import type { AgentDefinition, AgentRole, AgentScope } from "./schema.js";

function toStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [String(value)];
}

export function parseAgentFile(filePath: string, scope: AgentScope): AgentDefinition {
  const raw = readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error(`Agent ${filePath} is missing YAML frontmatter`);
  }

  const data = parse(match[1]) as Record<string, unknown>;
  const name = String(data.name ?? "").trim();
  if (!name) throw new Error(`Agent ${filePath} is missing name`);

  return {
    name,
    description: String(data.description ?? "").trim(),
    role: String(data.role ?? "custom") as AgentRole,
    tools: toStringArray(data.tools),
    excludeTools: toStringArray(data.excludeTools),
    model: String(data.model ?? "inherit"),
    thinking: String(data.thinking ?? "inherit"),
    canDelegate: Boolean(data.canDelegate ?? false),
    outputContract: String(data.outputContract ?? "forge-worker-contract"),
    instructions: match[2].trim(),
    filePath,
    scope,
    extends: data.extends ? String(data.extends) : undefined,
  };
}
