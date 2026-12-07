import type { ForgeExtensionApi } from "../extension.js";
import {
  formatRunLine,
  isActiveRun,
  reconcileRuns,
  type RunRecord,
} from "../state/runs.js";
import { resolveSlug } from "../state/store.js";

export function formatRuns(slug: string, runs: RunRecord[]): string {
  if (runs.length === 0) return `Forge runs — ${slug}\nNo runs recorded.`;
  const active = runs.filter(isActiveRun);
  const recent = runs.filter((run) => !isActiveRun(run));
  const lines = [`Forge runs — ${slug}`];
  if (active.length > 0) {
    lines.push("", `Active (${active.length})`);
    for (const run of active) lines.push(formatRunLine(run));
  }
  if (recent.length > 0) {
    lines.push("", `Recent (${recent.length})`);
    for (const run of recent.slice(0, 20)) lines.push(formatRunLine(run));
  }
  return lines.join("\n");
}

export function registerRunsCommand(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerCommand("forge:runs", {
    description: "List active and recent Forge subagent runs",
    handler: async (_args, ctx) => {
      const slug = resolveSlug(root);
      const runs = reconcileRuns(root, slug);
      ctx.ui?.notify?.(formatRuns(slug, runs));
    },
  });
}
