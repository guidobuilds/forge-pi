import assert from "node:assert/strict";
import test from "node:test";

import { defaultConfig } from "../src/config.js";
import { writeDraft } from "../src/state/store.js";
import { registerAdversaryRecordTool } from "../src/tools/adversary-record.js";
import { registerApproveTool } from "../src/tools/approve.js";
import { registerAskUserTool } from "../src/tools/ask-user.js";
import { registerFeatureStateTool } from "../src/tools/feature-state.js";
import { registerListAgentsTool } from "../src/tools/list-agents.js";
import { registerPlannerDraftTool } from "../src/tools/planner-draft.js";
import type { ForgeToolResult } from "../src/tools/result.js";
import { registerStatusTool } from "../src/tools/status.js";
import { registerTaskStateTool } from "../src/tools/task-state.js";
import { registerUseTool } from "../src/tools/use.js";
import { makePlan } from "./helpers/plan.js";
import { tempProject } from "./helpers/temp-project.js";

interface RegisteredTool {
  name: string;
  execute: (...args: unknown[]) => Promise<ForgeToolResult>;
}

/**
 * Pi's interactive UI renders a tool result with `result.content.filter(...)`.
 * A bare object (no `content` array) throws "Cannot read properties of
 * undefined (reading 'filter')" and crashes the session.
 */
function assertToolResultShape(tool: string, result: unknown): void {
  assert.ok(result && typeof result === "object", `${tool} must return an object`);
  const content = (result as { content?: unknown }).content;
  assert.ok(Array.isArray(content), `${tool} must return a content array`);
  for (const item of content) {
    assert.equal(typeof item, "object", `${tool} content entries must be objects`);
    assert.equal((item as { type?: unknown }).type, "text", `${tool} content entries must be text`);
    assert.equal(typeof (item as { text?: unknown }).text, "string", `${tool} text must be a string`);
  }
  assert.ok("details" in (result as object), `${tool} must return details`);
}

test("every non-spawning tool returns a Pi content/details result", async () => {
  const root = tempProject();
  const plan = makePlan();
  writeDraft(root, "demo", plan);

  const tools: RegisteredTool[] = [];
  const pi = {
    registerTool: (tool: RegisteredTool) => tools.push(tool),
    registerCommand: () => undefined,
  } as never;

  registerAskUserTool(pi);
  registerListAgentsTool(pi, root);
  registerUseTool(pi, root);
  registerStatusTool(pi, { root, config: defaultConfig() });
  registerPlannerDraftTool(pi, root);
  registerFeatureStateTool(pi, root);
  registerTaskStateTool(pi, root);
  registerAdversaryRecordTool(pi, root);
  registerApproveTool(pi, root);

  const inputs: Record<string, unknown> = {
    forge_ask_user: { question: "Continue?" },
    forge_list_agents: {},
    forge_use: { slug: "demo" },
    forge_status: {},
    forge_planner_draft: { slug: "demo", plan },
    forge_feature_state: { slug: "demo", featureId: "f1", state: "active" },
    forge_task_state: { slug: "demo", featureId: "f1", taskId: "f1-t1", state: "done" },
    forge_adversary_record: { slug: "demo", featureId: "f1", kind: "finding", summary: "test" },
    forge_approve: {},
  };

  assert.equal(tools.length, Object.keys(inputs).length);
  for (const tool of tools) {
    const result = await tool.execute("id", inputs[tool.name], undefined, undefined, {});
    assertToolResultShape(tool.name, result);
  }
});
