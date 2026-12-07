import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";

import {
  createTimeoutState,
  killCommand,
  stalled,
  timedOut,
  touch,
  type TimeoutConfig,
} from "./lifecycle.js";

export interface RpcClientOptions extends TimeoutConfig {
  command: string;
  args: string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
}

export interface RpcUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
  cost: number;
}

export interface RpcEvent {
  type: string;
  [key: string]: unknown;
}

export class RpcClient extends EventEmitter {
  readonly child: ChildProcess;
  private buffer = "";
  private text = "";
  private settled = false;
  private exited = false;
  private exitCode: number | null = null;
  private settleWaiters: Array<{ resolve: (text: string) => void; reject: (error: Error) => void }> = [];
  private readonly timeoutState;
  private readonly config: TimeoutConfig;
  private timer: NodeJS.Timeout | undefined;
  private abortTimer: NodeJS.Timeout | undefined;
  private usage: RpcUsage | undefined;
  private model: string | undefined;
  private stopReason: string | undefined;

  constructor(options: RpcClientOptions) {
    super();
    this.config = {
      totalTimeoutMs: options.totalTimeoutMs,
      stallTimeoutMs: options.stallTimeoutMs,
    };
    this.timeoutState = createTimeoutState();
    this.child = spawn(options.command, options.args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      // A process group lets terminate() take down tool grandchildren too.
      detached: process.platform !== "win32",
    });

    this.child.stdout?.setEncoding("utf8");
    this.child.stdout?.on("data", (chunk: string) => this.onData(chunk));
    this.child.stderr?.on("data", (chunk: Buffer) => this.emit("stderr", chunk.toString()));
    this.child.on("error", (error) => this.fail(error));
    this.child.on("exit", (code) => this.onExit(code));

    this.timer = setInterval(() => {
      if (this.timedOut()) {
        this.fail(new Error("RPC timed out"));
      } else if (this.stalled()) {
        this.fail(new Error("RPC stalled"));
      }
    }, 25);
    this.timer.unref?.();
  }

  get pid(): number | undefined {
    return this.child.pid;
  }

  getUsage(): RpcUsage | undefined {
    return this.usage;
  }

  getModel(): string | undefined {
    return this.model;
  }

  getStopReason(): string | undefined {
    return this.stopReason;
  }

  isRunning(): boolean {
    return !this.exited;
  }

  send(command: Record<string, unknown>): void {
    if (this.exited || !this.child.stdin?.writable) {
      throw new Error("RPC process is not running");
    }
    this.child.stdin.write(`${JSON.stringify(command)}\n`);
    touch(this.timeoutState);
  }

  async prompt(message: string): Promise<string> {
    this.send({ type: "prompt", message });
    return this.waitForSettled();
  }

  steer(message: string): void {
    this.send({ type: "steer", message });
  }

  abort(): void {
    if (!this.exited) this.send({ type: "abort" });
  }

  /**
   * Ask the child to abort, then terminate it if it has not exited within the
   * grace window. Safe to call more than once.
   */
  abortAndWait(graceMs = 1500): void {
    if (this.exited) return;
    try {
      this.abort();
    } catch {
      // The pipe may already be closed; dispose() below still kills the child.
    }
    if (this.abortTimer) return;
    this.abortTimer = setTimeout(() => {
      this.dispose();
    }, graceMs);
    this.abortTimer.unref?.();
  }

  waitForSettled(): Promise<string> {
    if (this.settled) return Promise.resolve(this.text);
    if (this.exited) return Promise.reject(new Error(`RPC exited with code ${this.exitCode ?? "unknown"}`));
    return new Promise((resolve, reject) => {
      this.settleWaiters.push({ resolve, reject });
    });
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.abortTimer) clearTimeout(this.abortTimer);
    this.terminate();
  }

  private terminate(): void {
    if (this.child.exitCode !== null) return;
    try {
      this.child.stdin?.end();
    } catch {
      // ignore
    }
    try {
      this.child.kill("SIGTERM");
    } catch {
      // ignore
    }
    const pid = this.child.pid;
    if (pid && process.platform !== "win32") {
      try {
        const { command, args } = killCommand(pid);
        spawn(command, args, { stdio: "ignore", windowsHide: true }).on("error", () => undefined);
      } catch {
        // ignore
      }
    }
    setTimeout(() => {
      if (this.child.exitCode === null) this.child.kill("SIGKILL");
    }, 250).unref?.();
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.onLine(line);
      newline = this.buffer.indexOf("\n");
    }
    touch(this.timeoutState);
  }

  private onLine(line: string): void {
    let event: RpcEvent;
    try {
      event = JSON.parse(line) as RpcEvent;
    } catch {
      this.emit("protocol-error", line);
      return;
    }
    this.emit("event", event);

    if (event.type === "response" && event.success === false) {
      const command = typeof event.command === "string" ? event.command : "request";
      const error = typeof event.error === "string" ? event.error : "unknown error";
      this.fail(new Error(`RPC ${command} failed: ${error}`));
      return;
    }

    if (
      event.type === "message_update" &&
      typeof event.assistantMessageEvent === "object" &&
      event.assistantMessageEvent !== null
    ) {
      const update = event.assistantMessageEvent as Record<string, unknown>;
      if (update.type === "text_delta" && typeof update.delta === "string") {
        this.text += update.delta;
      }
    }

    if (event.type === "message_end" && typeof event.message === "object" && event.message !== null) {
      this.captureMessage(event.message as Record<string, unknown>);
    }

    // agent_end is not final: retries, compaction recovery and queued
    // follow-ups can still run. Only agent_settled means Pi will not continue.
    if (event.type === "agent_settled") {
      this.settle();
    }
  }

  private captureMessage(message: Record<string, unknown>): void {
    if (message.role !== "assistant") return;
    if (typeof message.stopReason === "string") this.stopReason = message.stopReason;
    if (typeof message.model === "string") {
      const provider = typeof message.provider === "string" ? message.provider : undefined;
      this.model = provider ? `${provider}/${message.model}` : message.model;
    }
    const usage = message.usage;
    if (usage && typeof usage === "object" && !Array.isArray(usage)) {
      const raw = usage as Record<string, unknown>;
      const number = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
      const cost = raw.cost;
      const costTotal =
        cost && typeof cost === "object" && !Array.isArray(cost)
          ? number((cost as Record<string, unknown>).total)
          : number(cost);
      const input = number(raw.input);
      const output = number(raw.output);
      const cacheRead = number(raw.cacheRead);
      const cacheWrite = number(raw.cacheWrite);
      this.usage = {
        input,
        output,
        cacheRead,
        cacheWrite,
        total: number(raw.totalTokens) || input + output + cacheRead + cacheWrite,
        cost: costTotal,
      };
    }
  }

  private settle(): void {
    if (this.settled) return;
    this.settled = true;
    if (this.timer) clearInterval(this.timer);
    if (this.abortTimer) clearTimeout(this.abortTimer);
    for (const waiter of this.settleWaiters.splice(0)) waiter.resolve(this.text);
  }

  private onExit(code: number | null): void {
    this.exited = true;
    this.exitCode = code;
    if (this.timer) clearInterval(this.timer);
    if (this.abortTimer) clearTimeout(this.abortTimer);
    if (!this.settled) {
      this.fail(new Error(`RPC exited with code ${code ?? "unknown"}`));
    }
  }

  private fail(error: Error): void {
    if (this.settled) return;
    this.settled = true;
    this.exited = true;
    if (this.timer) clearInterval(this.timer);
    if (this.abortTimer) clearTimeout(this.abortTimer);
    this.terminate();
    for (const waiter of this.settleWaiters.splice(0)) waiter.reject(error);
  }

  private timedOut(): boolean {
    return timedOut(this.timeoutState, this.config);
  }

  private stalled(): boolean {
    return stalled(this.timeoutState, this.config);
  }
}
