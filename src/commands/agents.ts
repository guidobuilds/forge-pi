import { loadRegistry, type AgentRegistry } from "../agents/registry.js";
import type { ForgeExtensionApi } from "../extension.js";

export function formatAgents(registry: AgentRegistry): string {
  return registry.agents
    .map((agent) => {
      const tools = agent.tools.length > 0 ? agent.tools.join(", ") : "(none)";
      return `${agent.name} — ${agent.role} [${agent.scope}] — tools: ${tools}`;
    })
    .join("\n");
}

export function registerAgentsCommand(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerCommand("forge:agents", {
    description: "List effective Forge agents",
    handler: async (_args, ctx) => {
      const registry = loadRegistry({ root, includePiAgents: true });
      ctx.ui?.notify?.(formatAgents(registry));
    },
  });
}
