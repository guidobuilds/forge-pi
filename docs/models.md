# Models and effort

Forge resolves a model and thinking level for every dispatch. The value can come from the dispatch, a user effort profile, the user's per-agent config, the agent frontmatter, or the parent session.

## `inherit` means the parent session

`model: inherit` and `thinking: inherit` are resolved by the dispatching session:

- `model: inherit` → the parent's active `provider/model`, passed explicitly to the child.
- `thinking: inherit` → the parent's active thinking level, passed explicitly.

This is real inheritance. Forge never relies on the child's own defaults when a value is set to `inherit`.

## Precedence

Model and thinking resolve independently:

| Order | Model source | Thinking source |
|---|---|---|
| 1 | task `model` | task `thinking` |
| 2 | task `effort` profile | task `effort` profile |
| 3 | dispatch `model` | dispatch `thinking` |
| 4 | dispatch `effort` profile | dispatch `effort` profile |
| 5 | `agents[<name>].model` | `agents[<name>].thinking` |
| 6 | agent frontmatter `model` | agent frontmatter `thinking` |
| 7 | `inherit` → parent model | `inherit` → parent thinking |
| 8 | `defaultModel` | `defaultThinking` |
| 9 | Pi default | Pi default |

`inherit` is terminal at the layer where it appears: it does not fall through to a lower layer, it goes to the parent (or the configured default if the parent has no value).

## Configuration

`~/.forge/config.json` (user) and `.forge/config.json` (project). Project values merge over user values; per-agent entries merge by agent name.

```json
{
  "defaultModel": "anthropic/claude-sonnet-4-5",
  "defaultThinking": "medium",

  "agents": {
    "forge-seeker": { "model": "inherit", "thinking": "low" },
    "forge-planner": { "model": "inherit", "thinking": "high" },
    "forge-worker": { "model": "inherit", "thinking": "medium" },
    "forge-adversary": { "model": "inherit", "thinking": "high" }
  },

  "effortProfiles": {
    "low": { "thinking": "low" },
    "medium": { "thinking": "medium" },
    "high": { "model": "inherit", "thinking": "high" }
  }
}
```

- `agents` overrides the agent frontmatter for a role. It is the simplest place to pin a model or thinking level.
- `effortProfiles` is how the orchestrator asks for more or less effort without knowing model IDs. A profile can set `model`, `thinking`, or both.
- `defaultModel` and `defaultThinking` are fallbacks only when neither the parent nor the agent provides a value.

Valid thinking levels: `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, and `inherit`.

## Dispatch overrides

The orchestrator can pass `effort`, `model`, and `thinking` to `forge_dispatch`. The same fields are accepted on each `parallel` task and take precedence over the top-level values.

```json
{
  "agent": "forge-worker",
  "prompt": "Implement the auth flow",
  "effort": "high"
}
```

```json
{
  "parallel": [
    { "agent": "forge-seeker", "prompt": "Map auth", "effort": "low" },
    { "agent": "forge-worker", "prompt": "Build auth", "effort": "high", "model": "anthropic/claude-sonnet-4-5" }
  ]
}
```

Explicit models are validated against the session's scoped models (or the full available list when no scoping is configured). An unknown or ambiguous model fails immediately with the valid list instead of starting a child that will fail later.

## Inspecting the effective values

```text
/forge:models
```

shows the parent model/thinking and, for every agent, the effective model, thinking level, and the source of each value (`dispatch`, `effort:<name>`, `config`, `agent`, `parent`, `default`).

`forge_status` returns the same information plus the available models and active runs.
