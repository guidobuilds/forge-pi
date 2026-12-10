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
  onSessionReset,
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

test("the parent path registers the forge:last chip; the child path does not", async () => {
  resetForgeSession();
  const forge = captureForge(tempProject());
  assert.ok(forge.handlers.has("message_end"), "parent path must register message_end");
  assert.ok(forge.handlers.has("agent_end"), "parent path must register agent_end");

  const writes: Array<{ key: string; value: string | undefined }> = [];
  const ctx = {
    ui: { setStatus: (key: string, value: string | undefined) => writes.push({ key, value }) },
  };
  const messageEnd = forge.handlers.get("message_end")![0];
  const agentEnd = forge.handlers.get("agent_end")!.at(-1)!;

  // A user turn sets the chip; an assistant message never touches it; the
  // turn's end clears it. Only the forge:last key is ever written here.
  await messageEnd({ message: { role: "user", content: "build the auth flow\nplease" } }, ctx);
  await messageEnd({ message: { role: "assistant", content: "on it" } }, ctx);
  await agentEnd({}, ctx);
  assert.deepEqual(
    writes.map((entry) => entry.key),
    ["forge:last", "forge:last"],
  );
  assert.match(writes[0].value!, /^↩ build the auth flow$/);
  assert.equal(writes[1].value, undefined);

  // Session shutdown clears the chip through the reset seam.
  await messageEnd({ message: { role: "user", content: "again" } }, ctx);
  resetForgeSession();
  assert.equal(writes.at(-1)!.key, "forge:last");
  assert.equal(writes.at(-1)!.value, undefined);

  // The child path (FORGE_PI_CHILD=1) registers no chip handlers.
  const previous = process.env.FORGE_PI_CHILD;
  process.env.FORGE_PI_CHILD = "1";
  try {
    const child = captureForge(tempProject());
    assert.ok(!child.handlers.has("message_end"));
    assert.ok(!child.handlers.has("agent_end"));
  } finally {
    if (previous === undefined) delete process.env.FORGE_PI_CHILD;
    else process.env.FORGE_PI_CHILD = previous;
  }
  resetForgeSession();
});

// --- forge:last chip unit coverage (placed here while the plan's F3-T1 file
// entry carries a `.js` typo; the dedicated tests/last-prompt.test.ts is gated) ---

import { firstTextLine, LAST_PROMPT_KEY, registerLastPromptStatus } from "../src/ui/last-prompt.js";

interface ChipHandler {
  event: string;
  fn: (event: unknown, ctx: unknown) => unknown;
}

function chipHarness(): {
  handlers: ChipHandler[];
  statuses: Array<{ key: string; value: string | undefined }>;
  fire: (event: string, payload: unknown, ctx?: unknown) => void;
  uiCtx: unknown;
} {
  const handlers: ChipHandler[] = [];
  const statuses: Array<{ key: string; value: string | undefined }> = [];
  const ui = {
    setStatus: (key: string, value: string | undefined) => statuses.push({ key, value }),
  };
  const pi = {
    on: (event: string, fn: (event: unknown, ctx: unknown) => unknown) => handlers.push({ event, fn }),
  };
  registerLastPromptStatus(pi as never);
  const fire = (event: string, payload: unknown, ctx?: unknown) => {
    for (const handler of handlers) {
      if (handler.event === event) handler.fn(payload, ctx);
    }
  };
  return { handlers, statuses, fire, uiCtx: { ui } };
}

test("firstTextLine extracts the first text line of user content", () => {
  assert.equal(firstTextLine("hello\nworld"), "hello");
  assert.equal(firstTextLine([{ type: "text", text: "  hi there " }]), "hi there");
  assert.equal(firstTextLine([{ type: "image", url: "x" }, { type: "text", text: "after" }]), "after");
  assert.equal(firstTextLine([{ type: "image", url: "x" }]), undefined);
});

test("the chip: user message_end sets it clamped, other roles and missing ui are no-ops", () => {
  resetForgeSession();
  const h = chipHarness();
  assert.deepEqual(
    h.handlers.map((handler) => handler.event),
    ["message_end", "agent_end"],
  );

  // User message sets the chip, clamped to 40 code points after the arrow.
  h.fire("message_end", { message: { role: "user", content: "fix the auth bug\nplease" } }, h.uiCtx);
  assert.equal(h.statuses.at(-1)!.key, "forge:last");
  assert.match(h.statuses.at(-1)!.value!, /^↩ fix the auth bug$/);
  assert.ok([...(h.statuses.at(-1)!.value as string)].length <= 41);

  // Long line clamps with an ellipsis inside the budget.
  h.fire("message_end", { message: { role: "user", content: "x".repeat(80) } }, h.uiCtx);
  assert.ok(h.statuses.at(-1)!.value!.endsWith("…"));

  // Assistant/tool/no-role messages never touch it.
  const before = h.statuses.length;
  h.fire("message_end", { message: { role: "assistant", content: "on it" } }, h.uiCtx);
  h.fire("message_end", { message: { role: "tool", content: "out" } }, h.uiCtx);
  h.fire("message_end", { message: { content: "no role" } }, h.uiCtx);
  assert.equal(h.statuses.length, before);

  // Non-text content is a no-op.
  h.fire("message_end", { message: { role: "user", content: [{ type: "image", url: "x" }] } }, h.uiCtx);
  assert.equal(h.statuses.length, before);

  // A missing ui degrades to a no-op.
  assert.doesNotThrow(() => {
    h.fire("message_end", { message: { role: "user", content: "hi" } }, undefined);
    h.fire("agent_end", {}, undefined);
  });
  assert.equal(h.statuses.length, before);

  resetForgeSession();
});

test("the chip clears on agent_end and on session reset, and never writes the forge key", () => {
  resetForgeSession();
  const h = chipHarness();
  h.fire("message_end", { message: { role: "user", content: "run tests" } }, h.uiCtx);
  h.fire("agent_end", {}, h.uiCtx);
  const keys = h.statuses.map((entry) => entry.key);
  assert.ok(keys.length >= 2);
  assert.ok(keys.every((key) => key === LAST_PROMPT_KEY));
  assert.equal(h.statuses.at(-1)!.value, undefined);

  // Lifecycle order: set once per user turn, survives assistant messages,
  // cleared when the turn ends.
  h.fire("message_end", { message: { role: "user", content: "again" } }, h.uiCtx);
  assert.match(h.statuses.at(-1)!.value!, /again/);
  h.fire("message_end", { message: { role: "assistant", content: "ok" } }, h.uiCtx);
  assert.equal(h.statuses.length, keys.length + 1);
  h.fire("agent_end", {}, h.uiCtx);
  assert.equal(h.statuses.at(-1)!.value, undefined);

  // Session shutdown clears through the onSessionReset seam.
  h.fire("message_end", { message: { role: "user", content: "third" } }, h.uiCtx);
  resetForgeSession();
  assert.equal(h.statuses.at(-1)!.value, undefined);
});

test("a stale remembered ctx whose ui getter throws never blocks resetForgeSession (advisory A)", () => {
  resetForgeSession();
  const handlers: ChipHandler[] = [];
  registerLastPromptStatus({
    on: (event: string, fn: (e: unknown, c: unknown) => unknown) => handlers.push({ event, fn }),
  } as never);

  // A ctx invalidated by the host (reload / session replacement): touching
  // `ui` throws, exactly like the real ExtensionRunner after invalidate().
  // The chip captures the ctx while it is still alive, then the host turns
  // the same object stale.
  const stale: { ui: unknown } = { ui: { setStatus: () => undefined } };
  const messageEnd = handlers.find((handler) => handler.event === "message_end");
  assert.ok(messageEnd);
  messageEnd.fn({ message: { role: "user", content: "run tests" } }, stale);
  Object.defineProperty(stale, "ui", {
    get(): never {
      throw new Error("invalidated context");
    },
  });

  // Later hooks must still run and resetForgeSession must not throw: the
  // chip's clear degrades to a no-op instead of aborting the cleanup (which
  // would leave the "forge" key set).
  let laterHookRan = false;
  onSessionReset(() => {
    laterHookRan = true;
  });
  assert.doesNotThrow(() => resetForgeSession());
  assert.equal(laterHookRan, true);
  resetForgeSession();
});
