import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { AGENT_NAMES, renderAgent } from "../dist/src/prompts/compose.js";

const root = process.cwd();
const check = process.argv.includes("--check");
const writeHashes = process.argv.includes("--write-hashes");
const hashes = {};

for (const name of AGENT_NAMES) {
  const content = renderAgent(name, root);
  const path = join(root, "agents", `${name}.md`);

  if (check) {
    if (!existsSync(path) || readFileSync(path, "utf8") !== content) {
      console.error(`Prompt drift: ${path}`);
      process.exitCode = 1;
    }
  } else {
    mkdirSync(join(root, "agents"), { recursive: true });
    writeFileSync(path, content);
  }

  hashes[name] = createHash("sha256").update(content).digest("hex");
}

if (writeHashes) {
  mkdirSync(join(root, "tests", "fixtures", "prompts"), { recursive: true });
  writeFileSync(
    join(root, "tests", "fixtures", "prompts", "expected-hashes.json"),
    `${JSON.stringify(hashes, null, 2)}\n`,
  );
}

if (!check) console.log(`Wrote ${AGENT_NAMES.length} agents`);
else if (process.exitCode !== 1) console.log("Prompts are current");
