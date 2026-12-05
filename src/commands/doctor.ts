import type { ForgeExtensionApi } from "../extension.js";
import { formatDoctor, probeDoctor } from "../tools/doctor.js";

export function registerDoctorCommand(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerCommand("forge:doctor", {
    description: "Report Pi, forge-ai, MCP and recommended stack status",
    handler: async (_args, ctx) => {
      ctx.ui?.notify?.(formatDoctor(probeDoctor(root)));
    },
  });
}
