/**
 * Single owner of the orchestrator session state and of the one "forge" footer
 * status entry. Other modules read through this module instead of keeping their
 * own copies of the active flag, the applied selection or the run count.
 */

export interface OrchestratorSelection {
  /** Bare model id, without provider prefix. */
  model?: string;
  thinking?: string;
}

let active = false;
let selection: OrchestratorSelection | null = null;
let activeRunCount = 0;

/** Hooks invoked by resetForgeSession, e.g. dispatch clearing its module-level active-run map. */
const sessionResetHooks: Array<() => void> = [];

/**
 * Register a hook that run when resetForgeSession clears the session state, so
 * module-level owners (like the dispatch active-run map) reset together with
 * the session and never resurrect a phantom count after shutdown.
 */
export function onSessionReset(hook: () => void): void {
  sessionResetHooks.push(hook);
}

export function isForgeActive(): boolean {
  return active;
}

export function markForgeActive(): void {
  active = true;
}

export function setOrchestratorSelection(applied: OrchestratorSelection | null): void {
  selection = applied ? { model: applied.model, thinking: applied.thinking } : null;
}

export function getOrchestratorSelection(): OrchestratorSelection | null {
  return selection;
}

export function setActiveRuns(count: number): void {
  activeRunCount = count;
}

export function resetForgeSession(): void {
  active = false;
  selection = null;
  activeRunCount = 0;
  for (const hook of sessionResetHooks) hook();
}

/**
 * The single "forge" footer status label.
 *
 * - undefined while Forge is inactive;
 * - "forge" at activation, before a selection has been applied;
 * - "forge · <modelId>/<thinking>" once a selection is applied;
 * - "forge · <n> running" while dispatches are in flight;
 * - back to the selection label when the last run ends.
 */
export function forgeStatusLabel(): string | undefined {
  if (!active) return undefined;
  if (activeRunCount > 0) return `forge · ${activeRunCount} running`;
  if (selection?.model) {
    return selection.thinking
      ? `forge · ${selection.model}/${selection.thinking}`
      : `forge · ${selection.model}`;
  }
  return "forge";
}
