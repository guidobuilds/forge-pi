import { spawnSync } from "node:child_process";

const result = spawnSync(process.execPath, ["--test", "dist/tests/e2e.test.js"], {
  stdio: "inherit",
  env: { ...process.env, FORGE_PI_E2E: "1" },
});

process.exit(result.status ?? 1);
