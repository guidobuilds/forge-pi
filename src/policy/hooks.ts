import { readApproval, isApprovalCurrent } from "../state/approval.js";
import { readPlan, resolveSlug } from "../state/store.js";
import { decideTool } from "./decide.js";

export interface ChildPolicyOptions {
  root?: string;
  slug?: string;
  role?: string;
}

export function registerChildPolicy(
  pi: { on: (event: string, handler: (event: unknown, ctx?: unknown) => Promise<unknown> | unknown) => void },
  options: ChildPolicyOptions = {},
): void {
  const root = options.root ?? process.env.FORGE_PI_ROOT ?? process.cwd();
  const slug = options.slug || process.env.FORGE_PI_SLUG || resolveSlug(root);
  const role = options.role ?? process.env.FORGE_PI_AGENT ?? "custom";

  pi.on("tool_call", async (event) => {
    const record = (event ?? {}) as Record<string, unknown>;
    const toolName = String(record.toolName ?? record.tool ?? record.name ?? "");
    const input = (record.input ?? record.args ?? record.parameters ?? {}) as Record<string, unknown>;
    const plan = readPlan(root, slug);
    const approval = readApproval(root, slug);
    const approvalCurrent = plan ? isApprovalCurrent(root, slug, plan) : false;

    const decision = decideTool({
      toolName,
      input,
      role,
      root,
      slug,
      plan,
      approval,
      approvalCurrent,
    });

    return decision.block ? { block: true, reason: decision.reason } : undefined;
  });
}
