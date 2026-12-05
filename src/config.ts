import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface ForgeConfig {
  autoActivate: boolean;
  maxConcurrency: number;
  defaultModel?: string;
  defaultThinking?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
  agentsDirs: string[];
  rpcCommand: string;
  totalTimeoutMs: number;
  stallTimeoutMs: number;
  maxSubagentSpawnsPerRun: number;
}

const DEFAULTS: ForgeConfig = {
  autoActivate: false,
  maxConcurrency: 5,
  agentsDirs: [],
  rpcCommand: "pi",
  totalTimeoutMs: 30 * 60 * 1000,
  stallTimeoutMs: 4 * 60 * 1000,
  maxSubagentSpawnsPerRun: 64,
};

const ALLOWED = new Set(Object.keys(DEFAULTS));

export function loadConfig(
  projectRoot: string,
  userConfigPath: string = join(homedir(), ".forge", "config.json"),
): ForgeConfig {
  const config: ForgeConfig = { ...DEFAULTS };
  const files = [userConfigPath, join(projectRoot, ".forge", "config.json")];

  for (const file of files) {
    if (!existsSync(file)) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      throw new Error(`Invalid Forge config at ${file}: ${(error as Error).message}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Invalid Forge config at ${file}: expected a JSON object`);
    }
    for (const [key, value] of Object.entries(parsed)) {
      if (!ALLOWED.has(key)) {
        throw new Error(`Unknown Forge config key "${key}" in ${file}`);
      }
      (config as unknown as Record<string, unknown>)[key] = value;
    }
  }

  config.agentsDirs = [
    join(homedir(), ".forge", "agents"),
    join(projectRoot, ".forge", "agents"),
    ...config.agentsDirs,
  ].map((path) => resolve(path));

  return config;
}

export function defaultConfig(): ForgeConfig {
  return { ...DEFAULTS, agentsDirs: [...DEFAULTS.agentsDirs] };
}
