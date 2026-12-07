import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { DEFAULT_BUILTIN_AGENTS_DIR } from "./builtins.js";
import { parseAgentFile } from "./frontmatter.js";
import {
  RESERVED,
  validateAgentDefinition,
  type AgentDefinition,
  type AgentScope,
} from "./schema.js";

export interface RegistryOptions {
  root: string;
  builtinDir?: string;
  userDir?: string;
  projectDir?: string;
  piDir?: string;
  extraDirs?: string[];
  includePiAgents?: boolean;
}

export interface AgentRegistry {
  agents: AgentDefinition[];
  byName: Map<string, AgentDefinition>;
}

function markdownFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      files.push(...markdownFiles(path));
    } else if (entry.endsWith(".md")) {
      files.push(path);
    }
  }
  return files.sort();
}

function mergeAgent(base: AgentDefinition, override: AgentDefinition): AgentDefinition {
  return {
    ...base,
    ...override,
    name: override.name,
    description: override.description || base.description,
    instructions: override.instructions || base.instructions,
    tools: override.tools.length > 0 ? override.tools : base.tools,
    excludeTools: [...new Set([...base.excludeTools, ...override.excludeTools])],
    canDelegate: override.canDelegate || base.canDelegate,
    filePath: override.filePath,
    scope: override.scope,
    extends: override.extends,
  };
}

export function loadRegistry(options: RegistryOptions): AgentRegistry {
  const builtinDir = options.builtinDir ?? DEFAULT_BUILTIN_AGENTS_DIR;
  const userDir = options.userDir ?? join(homedir(), ".forge", "agents");
  const projectDir = options.projectDir ?? join(options.root, ".forge", "agents");
  const piDir = options.piDir ?? join(options.root, ".pi", "agents");
  const includePiAgents = options.includePiAgents ?? false;

  const byName = new Map<string, AgentDefinition>();
  const seenByScope = new Map<AgentScope, Set<string>>();

  const sources: Array<[AgentScope, string]> = [
    ["builtin", builtinDir],
    ["pi", piDir],
    ["user", userDir],
    ["project", projectDir],
    ...(options.extraDirs ?? []).map((dir): [AgentScope, string] => ["project", dir]),
  ];

  const seenDirs = new Set<string>();
  for (const [scope, dir] of sources) {
    if (scope === "pi" && !includePiAgents) continue;
    const normalized = resolve(dir);
    if (seenDirs.has(normalized)) continue;
    seenDirs.add(normalized);
    const seen = seenByScope.get(scope) ?? new Set<string>();
    seenByScope.set(scope, seen);

    for (const filePath of markdownFiles(dir)) {
      const definition = parseAgentFile(filePath, scope);
      validateAgentDefinition(definition, {
        allowReservedOverride: scope !== "builtin" && Boolean(definition.extends),
      });

      const existing = byName.get(definition.name);
      const isReserved = RESERVED.has(definition.name);

      if (seen.has(definition.name)) {
        throw new Error(
          `Duplicate agent "${definition.name}" in scope ${scope}: ${filePath}`,
        );
      }
      seen.add(definition.name);

      if (definition.extends) {
        const base = byName.get(definition.extends);
        if (!base) {
          throw new Error(
            `Agent "${definition.name}" in ${filePath} extends unknown agent "${definition.extends}"`,
          );
        }
        byName.set(definition.name, mergeAgent(base, definition));
      } else if (existing && !isReserved) {
        // A higher-precedence scope replaces a custom agent with the same name.
        byName.set(definition.name, definition);
      } else if (existing && isReserved && scope !== "builtin") {
        throw new Error(
          `Reserved agent "${definition.name}" in ${filePath} must declare extends instead of replacing the built-in`,
        );
      } else {
        byName.set(definition.name, definition);
      }
    }
  }

  return {
    agents: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)),
    byName,
  };
}
