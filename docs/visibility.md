# Subagent visibility

Forge shows what its subagents are doing from the parent Pi session, and records every run so you can inspect it later.

## Inline dispatch block

`forge_dispatch` streams child events into its tool block:

```text
⏳ forge-worker  build auth flow   2 tools · 01:12 · $0.04 · anthropic/claude-sonnet-4-5/high
   $ pnpm test
   → read src/auth/session.ts
⏳ forge-seeker  map auth surface  5 tools · 00:38
✓ forge-planner  plan             12.4k tok · $0.09
```

- The collapsed view shows status, duration, tool count, cost, effective model/thinking, and the last tool.
- `Ctrl+O` expands task, session directory, PID, full error, and usage.
- Parallel dispatches update every task simultaneously.
- Partial updates are throttled; they do not flood the transcript.

## Footer and widget

While Forge is active the footer always carries a single `forge` entry, and its text follows the orchestrator's state:

- `forge` right after activation, before a model choice has been applied;
- `forge · <model>/<thinking>` once the orchestrator selection is applied (and after any later `/model`, Ctrl+P or `/forge:model` change, including thinking-only changes — the label follows the live selection);
- `forge · N running` while dispatches are in flight;
- back to `<model>/<thinking>` when the last run ends — even when a run fails or dispatch throws: the run count is settled on every exit path, so a failed run never leaves a phantom `N running` label or a stale widget row behind;
- the entry is cleared on session shutdown.

A widget above the editor lists each active agent and its current tool while dispatches are active, and clears automatically when the last run finishes. Widget behaviour is unchanged: only the footer gained the always-present `forge` entry.

The footer is TUI-first. In RPC sessions the status value is still emitted, but replacing footer/header text is a no-op. There is no deactivation command: `/forge:off` does not exist — the `forge` entry clears only when the session shuts down.

## `/forge:runs`

The command prints a snapshot of active and recent runs. Extension commands run even while the agent is streaming, so you can inspect progress mid-dispatch:

```text
Forge runs — my-feature

Active (1)
⏳ forge-worker  running  01:12 · 2 tools · $0.04 · anthropic/claude-sonnet-4-5/high · bash pnpm test

Recent (2)
✓ forge-seeker  completed  00:38 · 5 tools · 1.2k tok · $0.01
✗ forge-planner failed     00:09 · 0 tools · Unknown model "…"
```

`forge_status` also includes the active and recent runs, the effective agent models, and the available models.

## Durable run records

Each run is written atomically to:

```text
.forge/<slug>/runs/<runId>.json
```

The record includes the agent, task preview, status, PID, session directory, model, thinking level, turns, tool calls, last tool, usage, cost, timestamps, and error.

Active runs are reconciled by PID: if the process no longer exists, the run is marked `stale` instead of hanging forever as `running`.

## Abort

Ctrl+C propagates to the child: Forge sends `abort`, then terminates the process tree if it does not exit within a short grace period. The run is recorded as `aborted`.

## Usage and cost

When a child finishes with provider usage, Forge appends it to the parent session with `pi.appendUsage`. Child cost therefore shows up in the footer and in `/session` totals.

## Child sessions

Each child keeps its own session under `.forge/sessions/<agent>-XXXX` and gets a readable `--name` such as `forge-forge-worker-<runId>`. The session directory is shown in the expanded run row and in the run record.

An interactive attach command is intentionally out of scope for this version.
