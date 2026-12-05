import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { AGENT_NAMES, renderAgent } from "../src/prompts/compose.js";

const root = process.cwd();
const expected = JSON.parse(
  readFileSync(join(root, "tests", "fixtures", "prompts", "expected-hashes.json"), "utf8"),
) as Record<string, string>;

test("agents match the canonical composition", () => {
  for (const name of AGENT_NAMES) {
    const generated = renderAgent(name, root);
    const committed = readFileSync(join(root, "agents", `${name}.md`), "utf8");
    assert.equal(committed, generated, `${name} drifted from its canonical prompt`);
  }
});

test("agent hashes match the fixture", () => {
  for (const name of AGENT_NAMES) {
    const content = readFileSync(join(root, "agents", `${name}.md`), "utf8");
    const hash = createHash("sha256").update(content).digest("hex");
    assert.equal(hash, expected[name], `${name} hash mismatch`);
  }
});

test("no legacy leaf or mode commands remain", () => {
  for (const name of AGENT_NAMES) {
    const content = readFileSync(join(root, "agents", `${name}.md`), "utf8");
    for (const forbidden of ["forge-worker-leaf", "/forge:fast", "/forge:auto", "/forge:strict"]) {
      assert.equal(content.includes(forbidden), false, `${name} contains ${forbidden}`);
    }
  }
});

test("each agent declares a role and tool policy", () => {
  for (const name of AGENT_NAMES) {
    const content = readFileSync(join(root, "agents", `${name}.md`), "utf8");
    assert.match(content, /^---\n/);
    assert.match(content, new RegExp(`name: ${name}`));
    assert.match(content, /role: /);
    assert.match(content, /tools: \[/);
  }
});
