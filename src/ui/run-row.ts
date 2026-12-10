/**
 * One compact, width-bounded row per subagent run — the minimal ambient UI.
 * Collapsed: glyph, agent, what it is doing, tool count, duration/cost only.
 * Expanded: the collapsed row plus `task:`, `last:`, `model:`, `session:`,
 * `pid:` and `error:` detail lines — built here, NOT reused from the verbose
 * `formatRunLine` (which stays exclusive to `/forge:runs`).
 *
 * A batch of runs can also be summarized as ONE aggregate line
 * (`formatRunSummary`) for the collapsed dispatch block, so the per-run
 * detail lives only in the `forge-runs` widget and the Ctrl+O expansion.
 */

import {
  formatCost,
  formatDuration,
  isActiveRun,
  runIcon,
  type RunRecord,
} from "../state/runs.js";
import { describeActivity } from "./activity.js";
import { clamp, RUN_ROW_BUDGET } from "./text.js";

export interface RunRowOptions {
  expanded?: boolean;
  budget?: number;
}

export interface RunRowsOptions extends RunRowOptions {
  max?: number;
  moreIndent?: string;
}

export interface RunSummaryOptions {
  /** Tally only the first `max` runs when given (bounded tallies). */
  max?: number;
}

/**
 * One row for one run.
 *
 * Collapsed templates (all ≤72 columns):
 *   `⏳ forge-worker · reading src/auth/session.ts · 3 tools · 0:42`
 *   `✓ forge-worker · 12 tools · $0.09`
 *   `✗ forge-planner · Unknown model "x"`
 *   `⊘ forge-worker · aborted`
 *
 * Rules: the glyph comes from runIcon; `N tools` is omitted at 0 (`1 tool`
 * singular); duration shows only while the run is active; `$cost` shows only
 * on terminal states with cost > 0. Model, thinking and tokens never appear
 * collapsed. Expanded builds the detail lines here (and adds a `model:` line
 * formatRunLine does not emit).
 */
export function formatRunRow(run: RunRecord, options: RunRowOptions = {}): string {
  if (options.expanded) {
    const lines = [collapsedRow(run), `   task: ${run.task}`];
    if (run.lastTool) lines.push(`   last: ${run.lastTool}`);
    if (run.model) {
      lines.push(`   model: ${run.model}${run.thinking ? `/${run.thinking}` : ""}`);
    }
    if (run.sessionDir) lines.push(`   session: ${run.sessionDir}`);
    if (run.pid) lines.push(`   pid: ${run.pid}`);
    if (run.error) lines.push(`   error: ${run.error}`);
    return lines.join("\n");
  }
  return collapsedRow(run);
}

function collapsedRow(run: RunRecord, budget: number = RUN_ROW_BUDGET): string {
  const parts = [`${runIcon(run)} ${run.agent}`];
  // Completed rows show only glyph, agent, tools and cost; every other state
  // carries one activity phrase (error line, aborted, or what it is doing).
  if (run.status !== "completed") parts.push(describeActivity(run));
  if (run.toolCalls > 0) {
    parts.push(`${run.toolCalls} tool${run.toolCalls === 1 ? "" : "s"}`);
  }
  if (isActiveRun(run)) {
    parts.push(formatDuration(run));
  } else if ((run.usage?.cost ?? 0) > 0) {
    parts.push(formatCost(run.usage?.cost ?? 0));
  }
  return clamp(parts.join(" · "), budget);
}

/**
 * Rows for a list of runs.
 *
 * Collapsed: capped at `max` rows with a final `<indent>… +N more` line; no
 * marker at exactly `max`. Expanded: every row, never capped.
 */
export function formatRunRows(runs: RunRecord[], options: RunRowsOptions = {}): string[] {
  const rows = runs.map((run) => formatRunRow(run, options));
  if (options.expanded) return rows;
  if (options.max === undefined || rows.length <= options.max) return rows;
  const indent = options.moreIndent ?? "  ";
  return [...rows.slice(0, options.max), `${indent}… +${rows.length - options.max} more`];
}

/** Sub-second and <1m spans read as seconds; longer spans reuse the M:SS
 * duration formatter from src/state/runs.ts. */
function formatSpan(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  return formatDuration({
    startedAt: new Date(0).toISOString(),
    endedAt: new Date(ms).toISOString(),
  } as RunRecord);
}

/**
 * ONE line for a whole batch of runs, e.g.:
 *   `3 runs · 2 completed · 1 error · 42.5s · $0.0042`
 *
 * Zero buckets are omitted (`1 error`, never `0 failed`); `failed`, `stalled`
 * and `timeout` all count as `error`. The span is the batch's wall clock
 * (earliest start → latest end, or now while anything is still active) and
 * the cost segment appears only when the total is > 0. An empty batch is
 * simply `0 runs`. Always a single line — no per-run rows, no wrapping.
 */
type SummaryBucket = "running" | "completed" | "error" | "aborted" | "stale";

function summaryBucket(run: RunRecord): SummaryBucket {
  if (isActiveRun(run)) return "running"; // pending, running, retrying, compacting
  switch (run.status) {
    case "completed":
      return "completed";
    case "aborted":
      return "aborted";
    case "stale":
      return "stale";
    default:
      return "error"; // failed, stalled, timeout
  }
}

export function formatRunSummary(runs: RunRecord[], options: RunSummaryOptions = {}): string {
  const tally = options.max !== undefined ? runs.slice(0, Math.max(0, options.max)) : runs;
  if (tally.length === 0) return "0 runs";

  const parts = [`${tally.length} run${tally.length === 1 ? "" : "s"}`];
  const buckets: Record<SummaryBucket, number> = {
    running: 0,
    completed: 0,
    error: 0,
    aborted: 0,
    stale: 0,
  };
  for (const run of tally) buckets[summaryBucket(run)] += 1;
  if (buckets.running > 0) parts.push(`${buckets.running} running`);
  if (buckets.completed > 0) parts.push(`${buckets.completed} completed`);
  if (buckets.error > 0) parts.push(`${buckets.error} error${buckets.error === 1 ? "" : "s"}`);
  if (buckets.aborted > 0) parts.push(`${buckets.aborted} aborted`);
  if (buckets.stale > 0) parts.push(`${buckets.stale} stale`);

  const starts = tally.map((run) => Date.parse(run.startedAt)).filter(Number.isFinite);
  if (starts.length > 0) {
    const ends = tally
      .map((run) => (run.endedAt ? Date.parse(run.endedAt) : Date.now()))
      .filter(Number.isFinite);
    parts.push(formatSpan(Math.max(0, Math.max(...ends) - Math.min(...starts))));
  }

  const cost = tally.reduce((total, run) => total + (run.usage?.cost ?? 0), 0);
  if (cost > 0) parts.push(formatCost(cost));
  return parts.join(" · ");
}
