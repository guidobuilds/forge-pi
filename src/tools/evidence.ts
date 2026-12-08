import { Type } from "typebox";

import { checkEvidence, runEvidence } from "../evidence/bridge.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export function registerEvidenceTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_evidence",
    description:
      "Run or check a Forge evidence receipt for a stable check id. Use check before trusting a recorded receipt.",
    parameters: Type.Object({
      slug: Type.String(),
      checkId: Type.String(),
      requirement: Type.Optional(Type.String()),
      argv: Type.Optional(Type.Array(Type.String())),
      requires: Type.Optional(Type.Array(Type.String())),
      mode: Type.Optional(Type.Union([Type.Literal("run"), Type.Literal("check")])),
    }),
    execute: async (_id, params) => {
      const input = params as {
        slug: string;
        checkId: string;
        requirement?: string;
        argv?: string[];
        requires?: string[];
        mode?: "run" | "check";
      };
      const options = {
        root,
        slug: input.slug,
        checkId: input.checkId,
        requirement: input.requirement,
        argv: input.argv,
        requires: input.requires,
      };
      const result = input.mode === "check" ? await checkEvidence(options) : await runEvidence(options);
      return toolResult(
        result,
        `${result.checkId}: ${result.state}${result.receiptPath ? ` (${result.receiptPath})` : ""}${result.output.trim() ? `\n${result.output.trim()}` : ""}`,
      );
    },
  });
}
