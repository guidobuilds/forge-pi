import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import type { ForgeConfig } from "../config.js";
import type { ForgeExtensionApi } from "../extension.js";
import { isForgeActive } from "../commands/activate.js";

export function registerStatusTool(
  pi: ForgeExtensionApi,
  options: { root: string; config: ForgeConfig },
): void {
  pi.registerTool({
    name: "forge_status",
    description: "Report Forge runtime status, active agents and current approval state.",
    parameters: Type.Object({}),
    execute: async () => {
      const registry = loadRegistry({ root: options.root, includePiAgents: true });
      const stateDir = join(options.root, ".forge", "forge-pi");
      const approvalPath = join(stateDir, "approval.json");
      const approval = existsSync(approvalPath)
        ? (JSON.parse(readFileSync(approvalPath, "utf8")) as unknown)
        : null;

      return {
        active: isForgeActive(),
        root: options.root,
        agents: registry.agents.length,
        agentNames: registry.agents.map((agent) => agent.name),
        approval,
        config: {
          maxConcurrency: options.config.maxConcurrency,
          rpcCommand: options.config.rpcCommand,
          autoActivate: options.config.autoActivate,
        },
      };
    },
  });
}
