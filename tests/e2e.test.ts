import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

test(
  "packed tarball installs and exposes the extension",
  { skip: process.env.FORGE_PI_E2E !== "1" },
  async () => {
    const temp = mkdtempSync(join(tmpdir(), "forge-pi-e2e-"));
    const packOutput = execFileSync("npm", ["pack", "--json", "--pack-destination", temp], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    const parsed = JSON.parse(packOutput) as
      | Array<{ filename: string }>
      | Record<string, { filename: string }>;
    const entry = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
    const tarball = join(temp, entry.filename);

    writeFileSync(
      join(temp, "package.json"),
      JSON.stringify({ name: "forge-pi-e2e", version: "1.0.0", private: true }),
    );
    execFileSync("npm", ["install", tarball, "--no-audit", "--no-fund", "--ignore-scripts"], {
      cwd: temp,
      stdio: "pipe",
    });

    const extension = await import(
      pathToFileURL(join(temp, "node_modules", "@guidubuilds", "forge-pi", "dist", "extensions", "forge.js")).href
    );
    assert.equal(typeof extension.default, "function");
  },
);
