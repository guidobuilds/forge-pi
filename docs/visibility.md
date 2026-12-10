# Subagent visibility

Forge shows what its subagents are doing from the parent Pi session, and records every run so you can inspect it later. The ambient UI is intentionally minimal: one width-bounded row per subagent, capped summaries on the surfaces that aggregate, and full detail only when you ask for it with `Ctrl+O`.

## Inline dispatch block

A `forge_dispatch` tool call renders one heading plus at most 3 task lines (none for a single dispatch):

```text
forge dispatch · parallel (4)
  forge-seeker · map the auth surface end to end
  forge-planner [medium] · plan the migration
  forge-worker · implement it
  … +1 more
```

While it runs, the tool result streams updates as a single aggregate line, and the final tool block in the transcript shows that same one line while it stays collapsed:

```text
3 runs · 2 completed · 1 error · 42.5s · $0.0042
```

The line is generated from `formatRunSummary` in `src/ui/run-row.ts`: it counts the runs by status (`failed`, `stalled` and `timeout` all count as `error`), omits zero buckets, shows the batch's wall-clock span, and appends the total cost only when it is non-zero. An empty batch reads `0 runs`.

The per-run rows never appear in the collapsed block. The `forge-runs` widget (next section) already shows the live per-run detail while dispatches are in flight — a collapsed block repeating those rows printed every agent line twice on the same screen. The detailed rows now exist on exactly two surfaces: the widget (live, capped at 3) and the block expanded with `Ctrl+O` (full, uncapped).

Each surface Forge owns caps differently — the collapsed block above and the mid-flight streaming summary sent through `onUpdate` are the same single `formatRunSummary` line; the `forge-runs` widget in the next section carries the per-run detail capped at 3 rows with a final `… +N more` marker.

A per-run row shows only the status glyph, the agent name, one short activity phrase, the tool count, and — while active — the elapsed time (`M:SS`). On terminal states the cost replaces the duration (`✓ forge-worker · 12 tools · $0.09`), a failed run leads with its error (`✗ forge-planner · Unknown model "x"`), and an aborted run says just that (`⊘ forge-worker · aborted`). Model, thinking level and token counts never appear collapsed.

`Ctrl+O` expands the block: every task line, every run with its `task:`, `last:`, `model:`, `session:`, `pid:` and `error:` detail lines, and a `total cost:` line when usage was reported:

```text
✗ forge-planner · Unknown model "x"
   task: plan the api
   error: Unknown model "x"
```

This expanded run snippet is generated from `formatRunRow(run, { expanded: true })` for the transcript surface.

Partial updates are throttled; they do not flood the transcript. In RPC sessions the same strings flow through the streaming path as plain text lines.

## Footer and widget

While Forge is active the footer always carries a single `forge` entry, and its text follows the orchestrator's state:

- `forge` right after activation, before a model choice has been applied;
- `forge · <model>/<thinking>` once the orchestrator selection is applied (and after any later `/model`, Ctrl+P or `/forge:model` change, including thinking-only changes — the label follows the live selection);
- `forge · N running` while dispatches are in flight;
- back to `<model>/<thinking>` when the last run ends — even when a run fails or dispatch throws: the run count is settled on every exit path, so a failed run never leaves a phantom `N running` label or a stale widget row behind;
- the entry is cleared on session shutdown.

While dispatches are in flight, a widget above the editor shows the per-run detail rows for the active runs, capped at 3 with a `… +N more` marker, and clears to nothing when the last run finishes. This is the live detailed surface: the collapsed inline block deliberately shows only the one-line summary instead of these rows, so the same agent row is never printed twice for one screen state. Only the footer gained the always-present `forge` entry.

## The `forge:last` chip

While a turn runs, the footer carries one extra transient entry `forge:last`, pointing back at the prompt you sent:

```text
↩ fix the auth bug and add tests
```

It is set from the user's `message_end` (first text line, clamped to 40 columns), never touched by assistant messages, cleared when the turn ends (`agent_end`) and on session shutdown. In RPC sessions the `setStatus` call is not dropped — it emits an `extension_ui_request` over the RPC channel (`dist/modes/rpc/rpc-mode.js:106-115`); what degrades to a no-op there is the footer/header replacement and the component factories, since RPC has no interactive chrome to replace. It never writes the `forge` key.

## `/forge:runs`

The command prints a snapshot of active and recent runs. Extension commands run even while the agent is streaming, so you can inspect progress mid-dispatch. This is the only surface that still uses the verbose `formatRunLine` format (status word, model/thinking and token counts inline):

```text
Forge runs — my-feature

Active (1)
⏳ forge-worker  running  0:42 · 3 tools · read src/auth/session.ts

Recent (2)
✓ forge-seeker  completed  0:00 · 5 tools · 1.2k tok · $0.01 · anthropic/claude-sonnet-4-5/high
✗ forge-planner  failed  0:09 · 0 tools · Unknown model "x"
```

When a run records a model, `formatRunLine` appends the `· <provider>/<model>/<thinking>` segment right after the usage block (before the last tool, which comes last in collapsed lines): the `✓ forge-seeker` row above shows it. Runs without a recorded model — like the failed row, whose model is unknown — omit the segment. This is the only surface that still uses the verbose `formatRunLine` format (status word, model/thinking and token counts inline).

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

When a child finishes with provider usage, Forge appends it to the parent session with `pi.appendUsage`. Child cost therefore shows up in the footer and in `/session` totals, and on the run's collapsed row once it reaches a terminal state.

## Child sessions

Each child keeps its own session under `.forge/sessions/<agent>-XXXX` and gets a readable `--name` such as `forge-forge-worker-<runId>`. The session directory is shown in the expanded run row and in the run record.

An interactive attach command is intentionally out of scope for this version.
