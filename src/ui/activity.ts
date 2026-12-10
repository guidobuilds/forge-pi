/**
 * One human phrase describing what a run is doing right now, derived from the
 * run record (not from internal logs): a terminal status wins, then transient
 * states, then tool activity, then thinking/starting.
 */

import type { RunRecord } from "../state/runs.js";
import { clamp, RUN_ROW_BUDGET } from "./text.js";

const ERROR_STATUSES = new Set(["failed", "stalled", "timeout", "stale"]);

const VERBS: Array<{ match: RegExp; verb: string }> = [
  { match: /^forge_status$|^forge_doctor$|^doctor$|^status$/i, verb: "checking status" },
  { match: /^forge_dispatch$/i, verb: "dispatching" },
  { match: /^read$|^reader$/i, verb: "reading" },
  { match: /^edit$|^write$|^multiedit$|^multi-edit$|^patch$/i, verb: "editing" },
  { match: /^bash$|^shell$|^exec$|^run$/i, verb: "running" },
  { match: /^grep$|^search$|^glob$|^find$|^ast-grep$/i, verb: "searching" },
  { match: /^ls$|^list$/i, verb: "listing" },
  { match: /^fetch$|^webfetch$|^http$/i, verb: "fetching" },
];

function pickTarget(args: Record<string, unknown>): string | undefined {
  const value = args.command ?? args.path ?? args.file_path ?? args.pattern ?? args.query ?? args.url;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * The most informative argument of a tool call, e.g. its command or path,
 * whitespace-collapsed — or undefined when the call carries no usable target.
 */
export function toolTargetArg(_name: unknown, args: unknown): string | undefined {
  if (!args || typeof args !== "object" || Array.isArray(args)) return undefined;
  const target = pickTarget(args as Record<string, unknown>);
  return target === undefined ? undefined : target.replace(/\s+/g, " ").trim();
}

/**
 * `"<tool> <target>"` — the label form `src/state/runs.ts` used to build
 * inline. When the tool call has no target argument, the bare tool name.
 */
export function toolTarget(name: unknown, args: unknown): string {
  const toolName = typeof name === "string" ? name : "tool";
  const target = toolTargetArg(name, args);
  return target === undefined ? toolName : `${toolName} ${target}`;
}

function verbFor(toolName: string): string {
  for (const { match, verb } of VERBS) {
    if (match.test(toolName)) return verb;
  }
  return `using ${toolName}`;
}

/**
 * What a run is doing, in one short phrase:
 * 1. failed/stalled/timeout/stale → first line of the error, else the status;
 * 2. aborted → "aborted";
 * 3. retrying → "retrying"; compacting → "compacting";
 * 4. no turn started yet → "starting";
 * 5. mid-tool → "<verb> <target>" (a trailing " (error)" on lastTool is
 *    stripped: a failed tool must not recolor the run);
 * 6. turns > 0 with no tool → "thinking".
 */
export function describeActivity(run: RunRecord): string {
  if (ERROR_STATUSES.has(run.status)) {
    const firstLine = (run.error ?? "").split("\n")[0].replace(/\s+/g, " ").trim();
    return firstLine ? clamp(firstLine, 40) : run.status;
  }
  switch (run.status) {
    case "aborted":
      return "aborted";
    case "retrying":
      return "retrying";
    case "compacting":
      return "compacting";
    default:
      break;
  }
  if (run.turns === 0) return "starting";
  if (run.lastTool) {
    // A failed tool appends " (error)"; that is logged detail, not activity.
    const bare = run.lastTool.replace(/\s+\(error\)$/, "").trim();
    const [toolName = "tool", ...targetParts] = bare.split(" ");
    const verb = verbFor(toolName);
    const target = targetParts.join(" ");
    return target ? `${verb} ${clamp(target, 29)}` : verb;
  }
  return "thinking";
}

/** Budget a single activity phrase gets inside a row (leaves room for the rest). */
export const ACTIVITY_BUDGET = RUN_ROW_BUDGET;
