# Forge canonical prompt snapshot

Source: `/home/dev/src/forge/artifacts` (`@guidubuilds/forge-ai` 0.13.0)
Composition: `composeBody(body, "opencode")` from `src/compose.ts`
Snapshot date: 2026-12-05

The five body files are the rendered canonical prompts used by `scripts/sync-prompts.mjs`.
Refresh them only when intentionally updating the pinned Forge prompt source; regenerate
the hashes with `node scripts/sync-prompts.mjs --write-hashes`.
