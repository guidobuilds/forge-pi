# Releasing

1. Run `npm ci`.
2. Run `npm run typecheck`, `npm run build:test` and `node --test dist/tests/*.test.js`.
3. Run `npm pack --dry-run` and inspect the tarball.
4. Run the opt-in e2e job with a pinned Pi version.
5. Bump `version`, update `CHANGELOG.md`, tag and publish.

CI runs Node 22 and 24. The live Pi e2e job is opt-in because it needs a model/provider.
