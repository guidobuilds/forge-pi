import assert from "node:assert/strict";
import test from "node:test";

import { activateForge, isForgeActive, ORCHESTRATOR_TOOLS } from "../src/commands/activate.js";

test("activation restricts the root to router tools", () => {
  let activeTools: string[] = [];
  const notifications: string[] = [];
  const api = {
    setActiveTools: (tools: string[]) => {
      activeTools = tools;
    },
    registerCommand: () => undefined,
    on: () => undefined,
    registerTool: () => undefined,
  };

  activateForge(api, { ui: { notify: (message: string) => notifications.push(message) } });

  assert.equal(isForgeActive(), true);
  assert.deepEqual(activeTools, ORCHESTRATOR_TOOLS);
  assert.equal(notifications.length, 1);
  assert.deepEqual(ORCHESTRATOR_TOOLS, [
    "forge_dispatch",
    "forge_status",
    "forge_use",
    "forge_approve",
    "forge_ask_user",
    "forge_list_agents",
    "forge_doctor",
  ]);
});
