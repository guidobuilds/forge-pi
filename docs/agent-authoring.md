# Agent authoring

Agents are Markdown files with YAML frontmatter. The body is the personality and operating instructions.

## Locations and precedence

1. Built-in agents shipped with the package.
2. `.pi/agents` (opt-in compatibility source).
3. `~/.forge/agents`.
4. `.forge/agents` (project override).

Project wins over user, user wins over built-in. A reserved built-in name must declare `extends`; it cannot be silently replaced.

## Frontmatter

```yaml
---
name: my-reviewer
description: Reviews changes for security regressions.
role: custom
tools: [read, grep, glob]
excludeTools: [write, edit, bash]
model: inherit
thinking: inherit
canDelegate: false
outputContract: forge-worker-contract
extends: forge-adversary
---
```

The body is the system prompt. Use `extends` to inherit and override a built-in or another agent. Custom agents default to `canDelegate: false`.

## Model and effort

`model: inherit` and `thinking: inherit` follow the dispatching session's active model and thinking level. Use `provider/modelId` or a bare model ID to pin a value.

A user can override any agent without editing its file:

```json
{
  "agents": {
    "my-reviewer": { "model": "anthropic/claude-sonnet-4-5", "thinking": "high" }
  }
}
```

The orchestrator can also pass `effort`, `model`, or `thinking` per dispatch. See [models.md](models.md) for the full precedence.
