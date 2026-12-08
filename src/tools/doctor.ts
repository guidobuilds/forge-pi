import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Type } from "typebox";

import { loadRegistry } from "../agents/registry.js";
import { resolveForgeAi } from "../evidence/bridge.js";
import { toolResult } from "./result.js";
import type { ForgeExtensionApi } from "../extension.js";

export interface DoctorReport {
  root: string;
  piVersion: string | null;
  forgeAi: string;
  agents: number;
  mcp: { user: boolean; project: boolean };
  stack: {
    piWebAccess: boolean;
    piLens: boolean;
    engram: boolean;
    piUsage: boolean;
  };
  recommendations: string[];
}

function piVersion(root: string): string | null {
  const local = join(root, "node_modules", ".bin", "pi");
  const command = existsSync(local) ? local : "pi";
  try {
    return execFileSync(command, ["--version"], { encoding: "utf8", timeout: 5000 }).trim();
  } catch {
    return null;
  }
}

function dependencies(root: string): Record<string, string> {
  try {
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<string, unknown>;
    return {
      ...((manifest.dependencies as Record<string, string> | undefined) ?? {}),
      ...((manifest.devDependencies as Record<string, string> | undefined) ?? {}),
      ...((manifest.peerDependencies as Record<string, string> | undefined) ?? {}),
    };
  } catch {
    return {};
  }
}

function hasDependency(deps: Record<string, string>, name: string): boolean {
  return Object.keys(deps).some((key) => key === name || key.startsWith(`${name}/`));
}

export function probeDoctor(root: string): DoctorReport {
  const deps = dependencies(root);
  const report: DoctorReport = {
    root,
    piVersion: piVersion(root),
    forgeAi: resolveForgeAi(root),
    agents: loadRegistry({ root, includePiAgents: true }).agents.length,
    mcp: {
      user: existsSync(join(homedir(), ".pi", "agent", "mcp.json")),
      project: existsSync(join(root, ".pi", "mcp.json")),
    },
    stack: {
      piWebAccess: hasDependency(deps, "pi-web-access"),
      piLens: hasDependency(deps, "pi-lens"),
      engram: hasDependency(deps, "engram"),
      piUsage: hasDependency(deps, "pi-usage"),
    },
    recommendations: [],
  };

  if (!report.mcp.project && !report.mcp.user) {
    report.recommendations.push(
      "Configure an MCP server for web/search in .pi/mcp.json or ~/.pi/agent/mcp.json.",
    );
  }
  if (!report.stack.piWebAccess && !report.mcp.project && !report.mcp.user) {
    report.recommendations.push("Install pi-web-access or add an MCP web server.");
  }
  if (!report.stack.piLens) report.recommendations.push("Install pi-lens for LSP, lint and typecheck feedback.");
  if (!report.stack.engram) report.recommendations.push("Install Engram separately for persistent memory.");
  if (!report.stack.piUsage) report.recommendations.push("Install pi-usage for usage and cost visibility.");

  return report;
}

export function formatDoctor(report: DoctorReport): string {
  const mcp = report.mcp.project ? "project" : report.mcp.user ? "user" : "missing";
  return [
    `Forge doctor — ${report.root}`,
    `Pi: ${report.piVersion ?? "not found"}`,
    `forge-ai: ${report.forgeAi}`,
    `Agents: ${report.agents}`,
    `MCP: ${mcp}`,
    `Stack: pi-web-access=${report.stack.piWebAccess}, pi-lens=${report.stack.piLens}, Engram=${report.stack.engram}, pi-usage=${report.stack.piUsage}`,
    report.recommendations.length > 0
      ? `Recommendations:\n- ${report.recommendations.join("\n- ")}`
      : "No missing recommendations.",
  ].join("\n");
}

export function registerDoctorTool(pi: ForgeExtensionApi, root: string = process.cwd()): void {
  pi.registerTool({
    name: "forge_doctor",
    description: "Report Pi, forge-ai, MCP and recommended stack status without installing anything.",
    parameters: Type.Object({}),
    execute: async () => {
      const report = probeDoctor(root);
      return toolResult(report, formatDoctor(report));
    },
  });
}
