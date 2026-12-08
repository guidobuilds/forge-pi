# Changelog

## Unreleased

- Fix interactive crash (`Cannot read properties of undefined (reading 'filter')`): every Forge tool now returns Pi's `{ content, details }` result shape, and tool output is no longer empty in the model context.
- Live subagent visibility: streamed tool block, footer status and widget, `/forge:runs`, and durable `.forge/<slug>/runs` records.
- Abort propagation, child usage accounting and stale-run reconciliation.
- Real `inherit` for model and thinking, per-agent `agents` config, `effortProfiles`, and per-dispatch/task `model`, `thinking` and `effort` overrides.
- Faster failure on rejected child prompts; wait for `agent_settled` instead of `agent_end`.
- `/forge:models` and expanded `forge_status`.
- Correct `agentsDirs` discovery, readable child session names and `forge_status` slug resolution.

## 0.1.0

- Initial `forge-pi` package.
- Router-only orchestrator, five-agent registry, RPC subagent runner.
- Verbal approval via `forge_approve`; `/forge:approve` optional alias.
- Role, ledger, approval, scope, risk, destructive and delivery policy gates.
- Adversary coverage and evidence bridge.
- Doctor, docs, pack and e2e scaffolding.
