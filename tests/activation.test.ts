import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { defaultConfig, type ForgeConfig, type ThinkingSetting } from "../src/config.js";
import { activateForge, isForgeActive, ORCHESTRATOR_TOOLS } from "../src/commands/activate.js";
import forgeExtension, { type ForgeExtensionApi } from "../src/extension.js";
import { activeRunCount, registerDispatchTool } from "../src/tools/dispatch.js";
import { registerStatusTool } from "../src/tools/status.js";
import {
  forgeStatusLabel,
  getOrchestratorSelection,
  markForgeActive,
  resetForgeSession,
  setOrchestratorSelection,
} from "../src/state/forge-session.js";
import { tempProject } from "./helpers/temp-project.js";

const fake = join(process.cwd(), "tests", "fixtures", "fake-pi-rpc.mjs");

function fakeCommand(root: string): string {
  const path = join(root, "fake-pi");
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`);
  chmodSync(path, 0o755);
  return path;
}

interface CapturedForge {
  handlers: Map<string, Array<(event: unknown, ctx: unknown) => Promise<unknown> | unknown>>;
  tools: Map<string, { name: string; execute: (...args: unknown[]) => Promise<unknown> }>;
  setModelCalls: number;
  setThinkingCalls: string[];
  pi: ForgeExtensionApi;
}

/**
 * Register the real extension on a capturing api: hooks land in `handlers`,
 * tools land in `tools`, and the host session is mocked so the tests can watch
 * setModel/setThinkingLevel without touching a session.
 */
function captureForge(_root?: string): CapturedForge {
  const handlers = new Map();
  const tools = new Map();
  const captured = { setModelCalls: 0, setThinkingCalls: [] as string[] };
  let thinking = "medium";
  const pi = {
    registerCommand: () => undefined,
    on: (event: string, fn: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(event, (handlers.get(event) ?? []).concat(fn));
    },
    registerTool: (tool: { name: string }) => {
      tools.set(tool.name, tool as never);
    },
    setActiveTools: () => undefined,
    setModel: async () => {
      captured.setModelCalls += 1;
      return true;
    },
    getThinkingLevel: () => thinking,
    setThinkingLevel: (level: string) => {
      captured.setThinkingCalls.push(level);
      thinking = level;
    },
  };
  forgeExtension(pi as ForgeExtensionApi);
  return { handlers, tools, ...captured, pi: pi as ForgeExtensionApi } as CapturedForge;
}

interface Dispatcher {
  tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> };
}

/** Register the real dispatch tool (against a fake rpc) so shutdown can be observed clearing runs. */
function captureDispatch(root: string, setThinkingCalls: string[]): Dispatcher {
  const config: ForgeConfig = {
    ...defaultConfig(),
    rpcCommand: fakeCommand(root),
  } as ForgeConfig;
  const tools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerDispatchTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        tools.push(tool),
      getThinkingLevel: () => setThinkingCalls.at(-1) ?? "medium",
    } as never,
    { root, config },
  );
  const tool = tools.find((item) => item.name === "forge_dispatch");
  assert.ok(tool);
  return { tool };
}

test("activation restricts the root to router tools and labels the footer forge", async () => {
  resetForgeSession();
  let activeTools: string[] = [];
  const notifications: string[] = [];
  const statuses: Array<string | undefined> = [];
  const api = {
    setActiveTools: (tools: string[]) => {
      activeTools = tools;
    },
    registerCommand: () => undefined,
    on: () => undefined,
    registerTool: () => undefined,
  };

  await activateForge(api, {
    ui: {
      notify: (message: string) => notifications.push(message),
      setStatus: (_key: string, value: string | undefined) => statuses.push(value),
    },
  });

  assert.equal(isForgeActive(), true);
  assert.deepEqual(activeTools, ORCHESTRATOR_TOOLS);
  assert.equal(notifications.length, 1);
  assert.equal(statuses[0], "forge");
  assert.equal(statuses.at(-1), "forge");
  assert.deepEqual(ORCHESTRATOR_TOOLS, [
    "forge_dispatch",
    "forge_status",
    "forge_use",
    "forge_approve",
    "forge_ask_user",
    "forge_list_agents",
    "forge_doctor",
  ]);
  resetForgeSession();
});

test("activation applies the orchestrator selection and relabels the footer", async () => {
  resetForgeSession();
  const notifications: string[] = [];
  const statuses: Array<string | undefined> = [];
  const setModelCalls: unknown[] = [];
  const setThinkingCalls: string[] = [];
  let thinking = "high";
  const api = {
    setActiveTools: () => undefined,
    registerCommand: () => undefined,
    on: () => undefined,
    registerTool: () => undefined,
    setModel: async (model: unknown) => {
      setModelCalls.push(model);
      return true;
    },
    getThinkingLevel: () => thinking,
    setThinkingLevel: (level: string) => {
      setThinkingCalls.push(level);
      thinking = level;
    },
  };
  const config: ForgeConfig = {
    ...defaultConfig(),
    agents: { forge: { model: "anthropic/claude-sonnet-4-5", thinking: "inherit" as ThinkingSetting } },
  };

  await activateForge(
    api,
    {
      model: { provider: "anthropic", id: "claude-sonnet-4-5" },
      thinkingLevel: "high",
      modelRegistry: {
        getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
        find: (provider: string | undefined, id: string) => ({ provider, id }),
      },
      ui: {
        notify: (message: string) => notifications.push(message),
        setStatus: (_key: string, value: string | undefined) => statuses.push(value),
      },
    },
    { root: process.cwd(), config },
  );

  assert.deepEqual(setModelCalls, []);
  assert.deepEqual(setThinkingCalls, []);
  assert.equal(statuses[0], "forge");
  assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/high");
  assert.equal(notifications.length, 2);
  assert.match(notifications[1], /Forge orchestrator: model claude-sonnet-4-5, thinking high\./);
  resetForgeSession();
});

test("model_select relabels the footer and never calls setModel/setThinkingLevel", async () => {
  resetForgeSession();
  const forge = captureForge(tempProject());
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const statuses: Array<string | undefined> = [];

  const handler = forge.handlers.get("model_select")?.[0];
  assert.ok(handler, "extension must register a model_select handler");
  const ctx = {
    model: { provider: "anthropic", id: "claude-haiku-4-5" },
    thinkingLevel: "medium",
    ui: { setStatus: (_key: string, value: string | undefined) => statuses.push(value) },
  };
  await handler({ model: ctx.model }, ctx);

  assert.equal(statuses.at(-1), "forge · claude-haiku-4-5/medium");
  assert.deepEqual(getOrchestratorSelection(), { model: "claude-haiku-4-5", thinking: "medium" });
  // Relabel-only: no re-application, no loops.
  assert.equal(forge.setModelCalls, 0);
  assert.deepEqual(forge.setThinkingCalls, []);
  resetForgeSession();
});

test("thinking_level_select relabels the thinking half and never calls setThinkingLevel/setModel", async () => {
  resetForgeSession();
  const forge = captureForge(tempProject());
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const statuses: Array<string | undefined> = [];

  const handler = forge.handlers.get("thinking_level_select")?.[0];
  assert.ok(handler, "extension must register a thinking_level_select handler");
  const ctx = {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "off",
    ui: { setStatus: (_key: string, value: string | undefined) => statuses.push(value) },
  };
  // The host applied the change already (cycleThinkingLevel); the handler only
  // relabels, so getThinkingLevel returns the new level and the payload echoes it.
  (forge.pi as unknown as { getThinkingLevel: () => string }).getThinkingLevel = () => "off";
  await handler({ level: "off" }, ctx);

  assert.equal(statuses.at(-1), "forge · claude-sonnet-4-5/off");
  assert.deepEqual(getOrchestratorSelection(), { model: "claude-sonnet-4-5", thinking: "off" });
  assert.deepEqual(forge.setThinkingCalls, []);
  assert.equal(forge.setModelCalls, 0);
  resetForgeSession();
});

test("a thinking-only change (no model_select) reaches footer and forge_status.orchestrator", async () => {
  resetForgeSession();
  const root = tempProject();
  const forge = captureForge(root);
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const statuses: Array<string | undefined> = [];

  // The host cycles the thinking level: it does NOT fire model_select, only
  // thinking_level_select. Before this handler existed the footer kept /high
  // while forge_status.models.thinking said off — a contradiction.
  const handler = forge.handlers.get("thinking_level_select")?.[0];
  assert.ok(handler);
  // The host applied the change already: getThinkingLevel reads back "off".
  (forge.pi as unknown as { getThinkingLevel: () => string }).getThinkingLevel = () => "off";
  await handler(
    { level: "off" },
    {
      model: { provider: "anthropic", id: "claude-sonnet-4-5" },
      thinkingLevel: "off",
      ui: { setStatus: (_key: string, value: string | undefined) => statuses.push(value) },
    },
  );
  assert.equal(forgeStatusLabel(), "forge · claude-sonnet-4-5/off");

  // Cross-check with the real forge_status tool.
  const statusTools: Array<{ name: string; execute: (...args: unknown[]) => Promise<unknown> }> = [];
  registerStatusTool(
    {
      registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
        statusTools.push(tool),
    } as never,
    { root, config: defaultConfig() },
  );
  const result = (await statusTools[0].execute("id", {}, undefined, undefined, {
    model: { provider: "anthropic", id: "claude-sonnet-4-5" },
    thinkingLevel: "off",
    modelRegistry: {
      getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
    },
  })) as { details: { orchestrator: { model: string | null; thinking: string | null }; models: { thinking: string | null } } };
  assert.equal(result.details.orchestrator.model, "claude-sonnet-4-5");
  assert.equal(result.details.orchestrator.thinking, "off");
  assert.equal(result.details.models.thinking, "off");
  resetForgeSession();
});

test("session_shutdown clears the forge status, resets state and empties active dispatch runs", async () => {
  resetForgeSession();
  const root = tempProject();
  const forge = captureForge(root);
  const dispatch = captureDispatch(root, forge.setThinkingCalls);
  markForgeActive();
  setOrchestratorSelection({ model: "claude-sonnet-4-5", thinking: "high" });
  const statuses: Array<string | undefined> = [];

  // Start a real stalled dispatch: the run stays in the map mid-flight.
  const previousMode = process.env.FAKE_MODE;
  process.env.FAKE_MODE = "stall";
  const controller = new AbortController();
  try {
    const inFlight = dispatch.tool
      .execute(
        "tool-shutdown",
        { agent: "forge-seeker", prompt: "map auth", effort: "high" },
        controller.signal,
        undefined,
        {
          model: { provider: "anthropic", id: "claude-sonnet-4-5" },
          thinkingLevel: "high",
          modelRegistry: {
            getAvailable: () => [{ provider: "anthropic", id: "claude-sonnet-4-5" }],
          },
          ui: { setStatus: () => undefined, setWidget: () => undefined },
        },
      )
      .catch(() => undefined);
    for (let i = 0; i < 50 && activeRunCount() === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(activeRunCount() > 0, "the stalled dispatch should be tracked mid-flight");

    const handler = forge.handlers.get("session_shutdown")?.[0];
    assert.ok(handler, "extension must register a session_shutdown handler");
    await handler(
      {},
      {
        ui: { setStatus: (_key: string, value: string | undefined) => statuses.push(value) },
      },
    );

    // The forge status is cleared, the session state is reset, and dispatch's
    // active-run map is emptied together with it (no phantom count resurrection).
    assert.equal(statuses.at(-1), undefined);
    assert.equal(isForgeActive(), false);
    assert.equal(forgeStatusLabel(), undefined);
    assert.equal(activeRunCount(), 0);

    controller.abort();
    await inFlight;
  } finally {
    controller.abort();
    resetForgeSession();
    if (previousMode === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = previousMode;
  }
});
