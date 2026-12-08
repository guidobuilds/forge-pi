import { Type } from "typebox";

import { toolResult } from "./result.js";
import type { ForgeCommandContext, ForgeExtensionApi } from "../extension.js";

export function registerAskUserTool(pi: ForgeExtensionApi): void {
  pi.registerTool({
    name: "forge_ask_user",
    description: "Ask the human a question, optionally with a fixed set of choices.",
    parameters: Type.Object({
      question: Type.String(),
      options: Type.Optional(Type.Array(Type.String())),
    }),
    execute: async (_id, params, _signal, _onUpdate, ctx) => {
      const input = params as { question: string; options?: string[] };
      const ui = (ctx as ForgeCommandContext | undefined)?.ui;
      if (input.options && input.options.length > 0 && ui?.select) {
        const answer = await ui.select(input.question, input.options);
        return toolResult({ answer }, answer ?? "No answer selected.");
      }
      if (ui?.input) {
        const answer = await ui.input(input.question);
        return toolResult({ answer }, answer ?? "No answer.");
      }
      return toolResult(
        { status: "blocked", reason: "No interactive UI is available for this question." },
        "No interactive UI is available for this question.",
      );
    },
  });
}
