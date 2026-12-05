import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type EvidenceState = "passed" | "failed" | "stale" | "missing" | "error";

export interface EvidenceOptions {
  root: string;
  slug: string;
  checkId: string;
  requirement?: string;
  argv?: string[];
  requires?: string[];
  timeoutMs?: number;
  command?: string;
  argsPrefix?: string[];
  env?: NodeJS.ProcessEnv;
}

export interface EvidenceResult {
  state: EvidenceState;
  checkId: string;
  receiptPath?: string;
  output: string;
  exitCode: number | null;
}

const STATES = new Set<EvidenceState>(["passed", "failed", "stale", "missing", "error"]);

export function resolveForgeAi(root: string): string {
  const local = join(root, "node_modules", ".bin", "forge-ai");
  return existsSync(local) ? local : "forge-ai";
}

function parseLastJson(stdout: string): Record<string, unknown> | null {
  const line = stdout.trim().split("\n").filter(Boolean).at(-1);
  if (!line) return null;
  try {
    const parsed = JSON.parse(line) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function stateFromExit(exitCode: number | null, parsed: Record<string, unknown> | null): EvidenceState {
  const reported = parsed?.state;
  if (typeof reported === "string" && STATES.has(reported as EvidenceState)) {
    return reported as EvidenceState;
  }
  if (exitCode === 0) return "passed";
  if (exitCode === 1) return "failed";
  return "error";
}

async function invoke(
  mode: "run" | "check",
  options: EvidenceOptions,
): Promise<EvidenceResult> {
  const command = options.command ?? resolveForgeAi(options.root);
  const args = [...(options.argsPrefix ?? [])];
  if (mode === "run") {
    args.push(
      "evidence",
      "run",
      "--slug",
      options.slug,
      "--check",
      options.checkId,
      "--requirement",
      options.requirement ?? options.checkId,
      "--cwd",
      options.root,
    );
    for (const requirement of options.requires ?? []) args.push("--requires", requirement);
    args.push("--", ...(options.argv ?? []));
  } else {
    args.push("evidence", "check", "--slug", options.slug, "--check", options.checkId, "--cwd", options.root);
  }

  try {
    const result = await execFileAsync(command, args, {
      cwd: options.root,
      env: options.env ?? process.env,
      timeout: options.timeoutMs ?? 120000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const parsed = parseLastJson(result.stdout);
    return {
      state: stateFromExit(0, parsed),
      checkId: options.checkId,
      receiptPath: typeof parsed?.receiptPath === "string" ? parsed.receiptPath : undefined,
      output: `${result.stdout}${result.stderr}`,
      exitCode: 0,
    };
  } catch (error) {
    const failure = error as Error & { code?: number | string; stdout?: string; stderr?: string };
    const stdout = failure.stdout ?? "";
    const stderr = failure.stderr ?? "";
    const parsed = parseLastJson(stdout);
    const exitCode = typeof failure.code === "number" ? failure.code : null;
    return {
      state: stateFromExit(exitCode, parsed),
      checkId: options.checkId,
      receiptPath: typeof parsed?.receiptPath === "string" ? parsed.receiptPath : undefined,
      output: `${stdout}${stderr}${failure.message}`,
      exitCode,
    };
  }
}

export function runEvidence(options: EvidenceOptions): Promise<EvidenceResult> {
  return invoke("run", options);
}

export function checkEvidence(options: EvidenceOptions): Promise<EvidenceResult> {
  return invoke("check", options);
}
