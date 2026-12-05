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
    if (mode === "steer") {
      send({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "waiting" } });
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
