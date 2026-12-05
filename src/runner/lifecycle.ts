export interface TimeoutConfig {
  totalTimeoutMs: number;
  stallTimeoutMs: number;
}

export interface TimeoutState {
  startedAt: number;
  lastActivity: number;
}

export function createTimeoutState(now: number = Date.now()): TimeoutState {
  return { startedAt: now, lastActivity: now };
}

export function touch(state: TimeoutState, now: number = Date.now()): void {
  state.lastActivity = now;
}

export function timedOut(state: TimeoutState, config: TimeoutConfig, now: number = Date.now()): boolean {
  return now - state.startedAt >= config.totalTimeoutMs;
}

export function stalled(state: TimeoutState, config: TimeoutConfig, now: number = Date.now()): boolean {
  return now - state.lastActivity >= config.stallTimeoutMs;
}

export function killCommand(
  pid: number,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === "win32") {
    return { command: "taskkill", args: ["/pid", String(pid), "/T", "/F"] };
  }
  return { command: "kill", args: ["-TERM", String(-pid)] };
}
