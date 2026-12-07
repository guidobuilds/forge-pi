import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import { RpcClient } from "../src/runner/rpc-client.js";

const fake = join(process.cwd(), "tests", "fixtures", "fake-pi-rpc.mjs");

function client(mode: string, overrides: { stallTimeoutMs?: number; totalTimeoutMs?: number } = {}) {
  return new RpcClient({
    command: process.execPath,
    args: [fake],
    cwd: process.cwd(),
    env: { ...process.env, FAKE_MODE: mode },
    stallTimeoutMs: overrides.stallTimeoutMs ?? 500,
    totalTimeoutMs: overrides.totalTimeoutMs ?? 2000,
  });
}

test("captures streamed assistant text until agent_settled", async (t) => {
  const rpc = client("normal");
  t.after(() => rpc.dispose());
  assert.equal(await rpc.prompt("hi"), "hello world");
});

test("steer delivers a follow-up and settles", async (t) => {
  const rpc = client("steer");
  t.after(() => rpc.dispose());
  const pending = rpc.prompt("hi");
  await new Promise((resolve) => setTimeout(resolve, 50));
  rpc.steer("go");
  assert.equal(await pending, "waitingsteered");
});

test("stall timeout rejects", async (t) => {
  const rpc = client("stall", { stallTimeoutMs: 60, totalTimeoutMs: 1000 });
  t.after(() => rpc.dispose());
  await assert.rejects(rpc.prompt("hi"), /stalled/);
});

test("non-zero child exit rejects", async (t) => {
  const rpc = client("exit");
  t.after(() => rpc.dispose());
  await assert.rejects(rpc.prompt("hi"), /exited with code 2/);
});

test("dispose stops the child", async (t) => {
  const rpc = client("stall");
  t.after(() => rpc.dispose());
  const pending = rpc.prompt("hi");
  rpc.dispose();
  await assert.rejects(pending, /exited|stalled/);
});

test("waits for agent_settled instead of settling on agent_end", async (t) => {
  const rpc = client("agent_end_first");
  t.after(() => rpc.dispose());
  assert.equal(await rpc.prompt("hi"), "first second");
});

test("rejects a prompt response with success:false", async (t) => {
  const rpc = client("error_response");
  t.after(() => rpc.dispose());
  await assert.rejects(rpc.prompt("hi"), /Unknown model/);
});

test("captures usage and model from the final assistant message", async (t) => {
  const rpc = client("events");
  t.after(() => rpc.dispose());
  assert.equal(await rpc.prompt("hi"), "event done");
  assert.deepEqual(rpc.getUsage(), {
    input: 100,
    output: 20,
    cacheRead: 5,
    cacheWrite: 2,
    total: 127,
    cost: 0.0123,
  });
  assert.equal(rpc.getModel(), "anthropic/claude-sonnet-4-5");
});
