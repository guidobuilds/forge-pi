# Tool permissions

Forge enforces permissions in three layers:

1. The agent's `tools` allowlist and `excludeTools` denylist.
2. The RPC child launch (`--tools` and `--exclude-tools`).
3. The child-side `tool_call` policy hook.

## Policy gates

- Role: the orchestrator cannot edit or execute; seeker and planner are read-only; the adversary cannot edit implementation.
- Ledger: direct writes to `.forge` are blocked; mediated Forge tools are the only state path.
- Approval: mutating tools require a current plan approval.
- Scope: writes must be inside `tasks[].files` of the managed plan.
- Risk: critical paths require a high-risk plan.
- Destructive shell: `rm -rf`, `git reset --hard`, force push and similar commands are blocked.
- Delivery: push/publish/deploy commands require a current approval.

The policy is a process boundary, not a sandbox. Use a container or Gondolin when you need OS isolation.
