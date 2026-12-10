import { DEFAULT_BUILTIN_AGENTS_DIR } from "./agents/builtins.js";
import { registerChildExtension } from "./extension-child.js";
import { registerAgentsCommand } from "./commands/agents.js";
import { registerActivateCommand, registerOrchestratorPrompt, activateForge } from "./commands/activate.js";
import { registerModelCommand } from "./commands/model.js";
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
import type { ForgeToolResult } from "./tools/result.js";
import { registerUseTool } from "./tools/use.js";
import { registerLastPromptStatus } from "./ui/last-prompt.js";
import { resetForgeSession, forgeStatusLabel, setOrchestratorSelection, getOrchestratorSelection } from "./state/forge-session.js";
import type { ThinkingLevel } from "./config.js";
import { isForgeActive } from "./state/forge-session.js";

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
      onUpdate?: (partial: ForgeToolResult<any>) => void,
      ctx?: unknown,
    ) => Promise<ForgeToolResult> | ForgeToolResult;
    renderCall?: (args: any, theme?: any, context?: any) => unknown;
    renderResult?: (result: any, options: any, theme?: any, context?: any) => unknown;
    executionMode?: "sequential" | "parallel";
  }): void;
  setActiveTools?(tools: string[]): void;
  setModel?(model: unknown): Promise<boolean> | boolean;
  getThinkingLevel?(): string;
  setThinkingLevel?(level: string): void;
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
    find?: (provider: string | undefined, id: string) => unknown;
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

  registerActivateCommand(pi, { root, config });
  registerModelCommand(pi, { root, config });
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
  // Transient "forge:last" chip: the last user prompt while a turn runs.
  // Parent path only — the child session never writes footer entries.
  registerLastPromptStatus(pi);

  pi.on("session_start", async (_event, ctx) => {
    if (config.autoActivate) await activateForge(pi, ctx, { root, config });
  });

  // Relabel the forge footer entry after any model change (the /model command,
  // Ctrl+P, or pi.setModel). Never call setModel/setThinkingLevel here: it
  // would oscillate, because model_select also fires for pi.setModel.
  pi.on("model_select", async (_event, ctx) => {
    if (!isForgeActive()) return undefined;
    setOrchestratorSelection({
      model: ctx?.model?.id,
      thinking: pi.getThinkingLevel?.() ?? (ctx?.thinkingLevel as ThinkingLevel | undefined),
    });
    ctx?.ui?.setStatus?.("forge", forgeStatusLabel());
    return undefined;
  });

  // The host's thinking-level control cycles the thinking level WITHOUT firing
  // model_select (notification-only event). Relabel the thinking half of the
  // footer and the stored selection only — never call setThinkingLevel or
  // setModel here, or the cycle would loop back into this handler.
  pi.on("thinking_level_select", async (event, ctx) => {
    if (!isForgeActive()) return undefined;
    const payload = (event ?? {}) as { level?: string; thinking?: string };
    const level =
      pi.getThinkingLevel?.() ??
      payload.level ??
      payload.thinking ??
      (ctx?.thinkingLevel as ThinkingLevel | undefined);
    if (!level) return undefined;
    setOrchestratorSelection({ model: getOrchestratorSelection()?.model, thinking: level });
    ctx?.ui?.setStatus?.("forge", forgeStatusLabel());
    return undefined;
  });

  pi.on("session_shutdown", async (_event, ctx) => {
    resetForgeSession();
    ctx?.ui?.setStatus?.("forge", undefined);
    return undefined;
  });
}
