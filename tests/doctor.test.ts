import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { probeDoctor } from "../src/tools/doctor.js";
import { tempProject } from "./helpers/temp-project.js";

test("doctor detects stack and MCP configuration", () => {
  const root = tempProject({
    "package.json": JSON.stringify({
      dependencies: {
        "pi-web-access": "*",
        "pi-lens": "*",
        engram: "*",
        "pi-usage": "*",
      },
    }),
    ".pi/mcp.json": JSON.stringify({ mcpServers: {} }),
  });

  const report = probeDoctor(root);
  assert.equal(report.mcp.project, true);
  assert.equal(report.stack.piWebAccess, true);
  assert.equal(report.stack.piLens, true);
  assert.equal(report.stack.engram, true);
  assert.equal(report.stack.piUsage, true);
  assert.equal(report.recommendations.length, 0);
});

test("doctor recommends missing MCP and stack pieces", () => {
  const root = tempProject({ "package.json": JSON.stringify({}) });
  const report = probeDoctor(root);
  assert.equal(report.mcp.project, false);
  assert.ok(report.recommendations.some((item) => item.includes("MCP")));
  assert.ok(report.recommendations.some((item) => item.includes("Engram")));
});
