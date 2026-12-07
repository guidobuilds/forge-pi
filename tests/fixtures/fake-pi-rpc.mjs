import readline from "node:readline";

const mode = process.env.FAKE_MODE ?? "normal";
const rl = readline.createInterface({ input: process.stdin });

function send(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

rl.on("line", (line) => {
  const command = JSON.parse(line);
  if (command.type === "prompt") {
    if (mode === "stall") return;
    if (mode === "exit") process.exit(2);
    if (mode === "error_response") {
      send({ type: "response", command: "prompt", success: false, error: "Unknown model" });
      return;
    }
    if (mode === "steer") {
      send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "waiting" } });
      return;
    }
    if (mode === "events") {
      send({ type: "agent_start" });
      send({ type: "turn_start" });
      send({ type: "tool_execution_start", toolCallId: "call-1", toolName: "bash", args: { command: "pnpm test" } });
      send({
        type: "tool_execution_end",
        toolCallId: "call-1",
        toolName: "bash",
        isError: false,
        result: { content: [{ type: "text", text: "ok" }] },
      });
      send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "event " } });
      send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "done" } });
      send({
        type: "message_end",
        message: {
          role: "assistant",
          model: "claude-sonnet-4-5",
          provider: "anthropic",
          stopReason: "end",
          usage: {
            input: 100,
            output: 20,
            cacheRead: 5,
            cacheWrite: 2,
            totalTokens: 127,
            cost: { total: 0.0123 },
          },
        },
      });
      send({ type: "agent_settled" });
      return;
    }
    if (mode === "agent_end_first") {
      send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "first" } });
      send({ type: "agent_end", messages: [] });
      setTimeout(() => {
        send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: " second" } });
        send({ type: "agent_settled" });
      }, 80);
      return;
    }
    send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "hello " } });
    send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "world" } });
    send({ type: "agent_settled" });
  } else if (command.type === "steer") {
    send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "steered" } });
    send({ type: "agent_settled" });
  } else if (command.type === "abort") {
    process.exit(0);
  } else if (command.type === "get_state") {
    send({ type: "response", command: "get_state", success: true, data: {} });
  }
});
