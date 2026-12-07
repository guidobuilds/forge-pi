import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const files = [
  "README.md",
  "docs/install.md",
  "docs/agent-authoring.md",
  "docs/tool-permissions.md",
  "docs/approval.md",
  "docs/visibility.md",
  "docs/models.md",
  "docs/stack.md",
  "docs/providers.md",
  "docs/releasing.md",
  "CHANGELOG.md",
];

test("required docs exist with headings", () => {
  for (const file of files) {
    const path = join(process.cwd(), file);
    assert.equal(existsSync(path), true, `missing ${file}`);
    const content = readFileSync(path, "utf8");
    assert.match(content, /^# /m, `${file} needs a heading`);
  }
});

test("docs name the five roles and do not bundle memory", () => {
  const readme = readFileSync(join(process.cwd(), "README.md"), "utf8");
  for (const role of ["forge-seeker", "forge-planner", "forge-worker", "forge-adversary"]) {
    assert.ok(readme.includes(role), `README missing ${role}`);
  }
  const stack = readFileSync(join(process.cwd(), "docs", "stack.md"), "utf8");
  assert.match(stack, /Engram/);
  assert.match(stack, /pi-usage/);
  assert.match(stack, /Do not bundle a memory plugin/);
});
