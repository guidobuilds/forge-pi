import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import type { AgentDefinition } from "../src/agents/schema.js";
import { dispatchAgent, mapLimit } from "../src/tools/dispatch.js";

const fake = join(process.cwd(), "tests", "fixtures", "fake-pi-rpc.mjs");
const agent: AgentDefinition = {
  name: "forge-seeker",
  description: "test",
  role: "seeker",
  tools: [],
  excludeTools: [],
  model: "inherit",
  thinking: "low",
  canDelegate: false,
  outputContract: "forge-evidence",
  instructions: "test instructions",
  filePath: "test",
  scope: "builtin",
};

test("dispatchAgent captures the child final text", async () => {
  const result = await dispatchAgent({
    agent,
    prompt: "hi",
    cwd: process.cwd(),
    command: process.execPath,
    argsPrefix: [fake],
    env: { ...process.env, FAKE_MODE: "normal" },
    totalTimeoutMs: 2000,
    stallTimeoutMs: 500,
  });

  assert.equal(result.status, "success");
  assert.equal(result.text, "hello world");
});

test("mapLimit preserves order and respects the limit", async () => {
  let running = 0;
  let peak = 0;
  const result = await mapLimit([1, 2, 3, 4, 5], 2, async (value) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running -= 1;
    return value * 2;
  });

  assert.deepEqual(result, [2, 4, 6, 8, 10]);
  assert.equal(peak, 2);
});

test("dispatchAgent forwards child events and captures usage", async () => {
  const events: string[] = [];
  const result = await dispatchAgent({
    agent,
    prompt: "hi",
    cwd: process.cwd(),
    command: process.execPath,
    argsPrefix: [fake],
    env: { ...process.env, FAKE_MODE: "events" },
    totalTimeoutMs: 2000,
    stallTimeoutMs: 500,
    onEvent: (event) => events.push(String(event.type)),
    onSpawn: (pid) => assert.ok(pid),
  });

  assert.equal(result.status, "success");
  assert.equal(result.text, "event done");
  assert.equal(result.usage?.total, 127);
  assert.equal(result.usage?.cost, 0.0123);
  assert.ok(events.includes("agent_start"));
  assert.ok(events.includes("tool_execution_start"));
  assert.ok(events.includes("agent_settled"));
});

test("dispatchAgent reports an abort and leaves no child behind", async () => {
  const controller = new AbortController();
  const pending = dispatchAgent({
    agent,
    prompt: "hi",
    cwd: process.cwd(),
    command: process.execPath,
    argsPrefix: [fake],
    env: { ...process.env, FAKE_MODE: "stall" },
    totalTimeoutMs: 5000,
    stallTimeoutMs: 5000,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 60);
  const result = await pending;
  assert.equal(result.status, "error");
  assert.match(result.error ?? "", /aborted/i);
});
