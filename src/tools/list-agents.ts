import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerListAgentsTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_list_agents",
    description: "List effective Forge agents with their tools, role and provenance.",
    parameters: Type.Object({}),
    execute: async () => {
      const registry = loadRegistry({ root, includePiAgents: true });
      const agents = registry.agents.map((agent) => ({
        name: agent.name,
        role: agent.role,
        scope: agent.scope,
        tools: agent.tools,
        excludeTools: agent.excludeTools,
        model: agent.model,
        thinking: agent.thinking,
        canDelegate: agent.canDelegate,
        filePath: agent.filePath,
      }));
      return toolResult(
        agents,
        agents.map((agent) => `${agent.name} · ${agent.role} · ${agent.scope}`).join("\n"),
      );
    },
  });
}
