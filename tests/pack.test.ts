import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

test("package manifest declares the Pi package surface", () => {
  const manifest = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));

  assert.equal(manifest.name, "@guidubuilds/forge-pi");
  assert.equal(manifest.keywords.includes("pi-package"), true);
  assert.equal(manifest.pi.extensions[0], "./dist/extensions/forge.js");
  assert.equal(manifest.peerDependencies["@earendil-works/pi-coding-agent"], "*");
  assert.equal(manifest.files.includes("dist/tests"), false);
  assert.equal(manifest.files.includes("dist/src"), true);
  assert.equal(manifest.files.includes("docs"), true);
});
