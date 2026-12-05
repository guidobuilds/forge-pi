# Approval

## Verbal approval is enough

The user does not need to run a slash command. The flow is:

1. The planner writes a managed plan draft.
2. The orchestrator presents a human-readable plan.
3. The user says “yes”, “approved”, “dale” or equivalent.
4. The orchestrator calls `forge_approve` with a short note.
5. The approval is stored in `.forge/<slug>/approval.json` and bound to the plan hash.

`/forge:approve <slug>` remains available as an optional alias, but it is not required.

## Invalidation

Any semantic change to the plan changes the hash and invalidates the approval. The orchestrator must ask again.

## Passing

Only `forge_adversary_record` can mark a feature `passing`, and only when the current evidence coverage matches the feature risk: low (one current check), moderate (two current checks), high (two independent adversary sessions).
