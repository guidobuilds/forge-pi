# @guidubuilds/forge-pi

Forge orchestration for Pi: a router-only orchestrator, specialist subagents, verbal approval, risk-proportional verification and evidence receipts.

## Install

```bash
pi install npm:@guidubuilds/forge-pi
```

Or from a local checkout:

```bash
pi install ./path/to/forge-pi
```

## Quick start

1. Open a Pi session in your project.
2. Run `/forge` to activate the orchestrator.
3. Ask for work. The orchestrator delegates to `forge-seeker`, `forge-planner`, `forge-worker` or `forge-adversary`.
4. When the plan is presented, approve it **verbally** in chat. The orchestrator records that approval with `forge_approve`; `/forge:approve` is only an optional alias.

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
- [Stack](docs/stack.md)
- [Providers](docs/providers.md)
- [Releasing](docs/releasing.md)
