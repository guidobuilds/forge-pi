import { DEFAULT_BUILTIN_AGENTS_DIR } from "./agents/builtins.js";
import { registerChildExtension } from "./extension-child.js";
import { registerAgentsCommand } from "./commands/agents.js";
import { activateForge, registerActivateCommand, registerOrchestratorPrompt } from "./commands/activate.js";
import { loadConfig } from "./config.js";
import { registerApproveTool } from "./tools/approve.js";
import { registerAskUserTool } from "./tools/ask-user.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { registerDispatchTool } from "./tools/dispatch.js";
import { registerDoctorTool } from "./tools/doctor.js";
import { registerListAgentsTool } from "./tools/list-agents.js";
import { registerStatusTool } from "./tools/status.js";
import { registerUseTool } from "./tools/use.js";

export interface ForgeExtensionApi {
  registerCommand(
    name: string,
    options: {
      description?: string;
      handler: (args: string, ctx: ForgeCommandContext) => Promise<void> | void;
    },
  ): void;
  on(event: string, handler: (event: unknown, ctx: ForgeCommandContext) => Promise<unknown> | unknown): void;
  registerTool(tool: {
    name: string;
    description?: string;
    parameters?: unknown;
    execute: (...args: unknown[]) => Promise<unknown> | unknown;
  }): void;
  setActiveTools?(tools: string[]): void;
  sendMessage?(message: unknown): void;
}

export interface ForgeCommandContext {
  ui?: {
    notify?: (message: string) => void;
    setStatus?: (key: string, value: string) => void;
    select?: (title: string, options: string[]) => Promise<string | undefined>;
    input?: (title: string, placeholder?: string) => Promise<string | undefined>;
  };
  [key: string]: unknown;
}

export default function forgeExtension(pi: ForgeExtensionApi): void {
  if (process.env.FORGE_PI_CHILD === "1") {
    registerChildExtension(pi);
    return;
  }

  const root = process.cwd();
  const config = loadConfig(root);

  registerActivateCommand(pi);
  registerOrchestratorPrompt(pi, DEFAULT_BUILTIN_AGENTS_DIR);
  registerListAgentsTool(pi, root);
  registerAgentsCommand(pi, root);
  registerDispatchTool(pi, { root, config });
  registerDoctorTool(pi, root);
  registerDoctorCommand(pi, root);
  registerApproveTool(pi, root);
  registerUseTool(pi, root);
  registerStatusTool(pi, { root, config });
  registerAskUserTool(pi);

  pi.on("session_start", async (_event, ctx) => {
    if (config.autoActivate) activateForge(pi, ctx);
  });
}
