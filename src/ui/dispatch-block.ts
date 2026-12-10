/**
 * The forge_dispatch tool block: one heading line, then the tasks. Collapsed
 * shows nothing for a single task (the heading already says who runs) and at
 * most 3 prompt lines for a parallel dispatch; Ctrl+O reveals every line.
 */

import { clamp, RUN_ROW_BUDGET } from "./text.js";

export interface DispatchTaskLike {
  agent?: string;
  prompt?: string;
  effort?: string;
}

export interface DispatchTasksOptions {
  expanded?: boolean;
  max?: number;
  budget?: number;
}

/** `forge dispatch · <agent>` for one task, `forge dispatch · parallel (N)` for many. */
export function formatDispatchHeading(tasks: DispatchTaskLike[], budget: number = RUN_ROW_BUDGET): string {
  if (tasks.length > 1) return `forge dispatch · parallel (${tasks.length})`;
  const agent = tasks[0]?.agent ?? "…";
  // The prefix is never sacrificed: clamp the agent segment to whatever the
  // budget leaves, so a very long (or CJK) agent name cannot push the heading
  // past RUN_ROW_BUDGET cells.
  const prefix = "forge dispatch · ";
  const agentBudget = Math.max(1, budget - prefix.length);
  return `${prefix}${clamp(agent, agentBudget)}`;
}

function taskLine(task: DispatchTaskLike): string {
  const agent = task.agent ?? "…";
  const prompt = task.prompt ?? "";
  return `${agent}${task.effort ? ` [${task.effort}]` : ""} · ${prompt}`;
}

/**
 * The prompt lines under the heading.
 *
 * Collapsed: zero lines for a single task; up to `max` (default 3) clamped
 * lines for parallel, plus `… +N more` when truncated. Expanded: every task,
 * never truncated. Each line stays within `budget` (default RUN_ROW_BUDGET)
 * columns, keeping the two-space indent.
 */
export function formatDispatchTasks(
  tasks: DispatchTaskLike[],
  options: DispatchTasksOptions = {},
): string[] {
  const budget = options.budget ?? RUN_ROW_BUDGET;
  const indent = "  ";
  const content = (task: DispatchTaskLike): string =>
    clamp(taskLine(task), Math.max(1, budget - indent.length));
  if (options.expanded) return tasks.map((task) => `${indent}${content(task)}`);
  if (tasks.length <= 1) return [];
  const max = options.max ?? 3;
  const lines = tasks.slice(0, max).map((task) => `${indent}${content(task)}`);
  if (tasks.length > max) lines.push(`${indent}… +${tasks.length - max} more`);
  return lines;
}
