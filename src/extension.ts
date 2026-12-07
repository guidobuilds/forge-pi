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
import { registerModelsCommand } from "./commands/models.js";
import { registerRunsCommand } from "./commands/runs.js";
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
    label?: string;
    description?: string;
    promptSnippet?: string;
    promptGuidelines?: string[];
    parameters?: unknown;
    execute: (
      toolCallId: string,
      params: unknown,
      signal?: AbortSignal,
      onUpdate?: (partial: unknown) => void,
      ctx?: unknown,
    ) => Promise<unknown> | unknown;
    renderCall?: (args: any, theme?: any, context?: any) => unknown;
    renderResult?: (result: any, options: any, theme?: any, context?: any) => unknown;
    executionMode?: "sequential" | "parallel";
  }): void;
  setActiveTools?(tools: string[]): void;
  sendMessage?(message: unknown): void;
  appendUsage?(record: {
    kind: string;
    provider?: string;
    model?: string;
    usage: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
      totalTokens: number;
      cost: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
    };
    note?: string;
  }): void;
}

export interface ForgeCommandContext {
  ui?: {
    notify?: (message: string) => void;
    setStatus?: (key: string, value: string | undefined) => void;
    setWidget?: (key: string, lines: string[] | undefined) => void;
    select?: (title: string, options: string[]) => Promise<string | undefined>;
    input?: (title: string, placeholder?: string) => Promise<string | undefined>;
  };
  model?: { provider: string; id: string };
  thinkingLevel?: string;
  modelRegistry?: {
    getAvailable?: () => Array<{ provider: string; id: string }>;
  };
  scopedModels?: Array<{ model: { provider: string; id: string } }>;
  hasUI?: boolean;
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
  registerRunsCommand(pi, root);
  registerModelsCommand(pi, root, config);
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
