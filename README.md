# @guidubuilds/forge-pi

Forge orchestration for Pi: a router-only orchestrator, specialist subagents, verbal approval, risk-proportional verification and evidence receipts.

## Install

Install Pi first:

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

Then install Forge from a local checkout. The npm package is not published yet:

```bash
cd /path/to/forge-pi
npm install
npm run build
pi install /path/to/forge-pi
```

Once published, `pi install npm:@guidubuilds/forge-pi` will also work.

## Quick start

1. Open a Pi session in your project.
2. Run `/forge` to activate the orchestrator.
3. Ask for work. The orchestrator delegates to `forge-seeker`, `forge-planner`, `forge-worker` or `forge-adversary`.
4. When the plan is presented, approve it **verbally** in chat. The orchestrator records that approval with `forge_approve`; `/forge:approve` is only an optional alias.
5. Watch subagents inline — one compact row per agent (`⏳ forge-worker · reading src/auth/session.ts · 3 tools · 0:42`), `… +N more` markers on the capped surfaces, and full detail behind `Ctrl+O` — plus a transient `↩ <last prompt>` footer chip while a turn runs, and `/forge:runs` for the full log. Check effective models with `/forge:models`, and change the orchestrator's model/thinking live with `/forge:model`. While Forge is active the footer always carries a `forge` entry — bare `forge` when activated, `forge · <model>/<thinking>` once a selection is applied, and `forge · N running` during dispatches.

## Roles

- `forge` — router-only orchestrator; asks questions and dispatches.
- `forge-seeker` — read-only evidence collection and repo mapping.
- `forge-planner` — managed plan and feature list.
- `forge-worker` — implementation, operations and verification.
- `forge-adversary` — independent adversarial review and passing gate.

## Approval

Verbal approval is enough. The orchestrator calls `forge_approve` after you say yes. The approval is bound to the plan hash and is invalidated by semantic plan changes. See [docs/approval.md](docs/approval.md).

## Stack

Web + MCP + LSP are documented in [docs/stack.md](docs/stack.md). No memory plugin is bundled; install Engram separately. `pi-usage` is recommended for usage and cost visibility.

## Docs

- [Install](docs/install.md)
- [Agent authoring](docs/agent-authoring.md)
- [Tool permissions](docs/tool-permissions.md)
- [Approval](docs/approval.md)
- [Subagent visibility](docs/visibility.md)
- [Models and effort](docs/models.md)
- [Stack](docs/stack.md)
- [Providers](docs/providers.md)
- [Releasing](docs/releasing.md)
