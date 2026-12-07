import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
export type ThinkingSetting = ThinkingLevel | "inherit";

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return typeof value === "string" && (THINKING_LEVELS as readonly string[]).includes(value);
}

export function isThinkingSetting(value: unknown): value is ThinkingSetting {
  return value === "inherit" || isThinkingLevel(value);
}

export interface AgentModelSetting {
  /** "inherit" follows the dispatching session, or use "provider/modelId" / a bare model ID. */
  model?: string;
  /** A Pi thinking level, or "inherit" to follow the dispatching session. */
  thinking?: ThinkingSetting;
}

export interface EffortProfile {
  model?: string;
  thinking?: ThinkingSetting;
}

export interface ForgeConfig {
  autoActivate: boolean;
  maxConcurrency: number;
  defaultModel?: string;
  defaultThinking?: ThinkingLevel;
  agentsDirs: string[];
  rpcCommand: string;
  totalTimeoutMs: number;
  stallTimeoutMs: number;
  maxSubagentSpawnsPerRun: number;
  /** Per-agent overrides, keyed by agent name. */
  agents: Record<string, AgentModelSetting>;
  /** Per-effort overrides used by the orchestrator's `effort` dispatch hint. */
  effortProfiles: Record<string, EffortProfile>;
}

const DEFAULTS: ForgeConfig = {
  autoActivate: false,
  maxConcurrency: 5,
  agentsDirs: [],
  rpcCommand: "pi",
  totalTimeoutMs: 30 * 60 * 1000,
  stallTimeoutMs: 4 * 60 * 1000,
  maxSubagentSpawnsPerRun: 64,
  agents: {},
  effortProfiles: {
    low: { thinking: "low" },
    medium: { thinking: "medium" },
    high: { thinking: "high" },
  },
};

const ALLOWED = new Set(Object.keys(DEFAULTS));

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateSetting(
  value: unknown,
  file: string,
  scope: string,
  key: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`Invalid Forge config at ${file}: ${scope}.${key} must be an object`);
  }
  for (const [field, fieldValue] of Object.entries(value)) {
    if (field === "model") {
      if (typeof fieldValue !== "string" || fieldValue.trim().length === 0) {
        throw new Error(`Invalid Forge config at ${file}: ${scope}.${key}.model must be a non-empty string`);
      }
      continue;
    }
    if (field === "thinking") {
      if (!isThinkingSetting(fieldValue)) {
        throw new Error(
          `Invalid Forge config at ${file}: ${scope}.${key}.thinking must be "inherit" or one of ${THINKING_LEVELS.join(
            ", ",
          )}`,
        );
      }
      continue;
    }
    throw new Error(`Invalid Forge config at ${file}: unknown ${scope}.${key} field "${field}"`);
  }
  return value;
}

function validateAgentSettings(value: unknown, file: string): Record<string, AgentModelSetting> {
  if (!isRecord(value)) {
    throw new Error(`Invalid Forge config at ${file}: agents must be an object`);
  }
  const settings: Record<string, AgentModelSetting> = {};
  for (const [name, setting] of Object.entries(value)) {
    settings[name] = validateSetting(setting, file, "agents", name) as AgentModelSetting;
  }
  return settings;
}

function validateEffortProfiles(value: unknown, file: string): Record<string, EffortProfile> {
  if (!isRecord(value)) {
    throw new Error(`Invalid Forge config at ${file}: effortProfiles must be an object`);
  }
  const profiles: Record<string, EffortProfile> = {};
  for (const [name, profile] of Object.entries(value)) {
    profiles[name] = validateSetting(profile, file, "effortProfiles", name) as EffortProfile;
  }
  return profiles;
}

export function loadConfig(
  projectRoot: string,
  userConfigPath: string = join(homedir(), ".forge", "config.json"),
): ForgeConfig {
  const config: ForgeConfig = defaultConfig();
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
      if (key === "agents") {
        config.agents = { ...config.agents, ...validateAgentSettings(value, file) };
        continue;
      }
      if (key === "effortProfiles") {
        config.effortProfiles = { ...config.effortProfiles, ...validateEffortProfiles(value, file) };
        continue;
      }
      if (key === "defaultThinking" && value !== undefined && !isThinkingLevel(value)) {
        throw new Error(
          `Invalid Forge config at ${file}: defaultThinking must be one of ${THINKING_LEVELS.join(", ")}`,
        );
      }
      if (key === "defaultModel" && value !== undefined && typeof value !== "string") {
        throw new Error(`Invalid Forge config at ${file}: defaultModel must be a string`);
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
  return {
    ...DEFAULTS,
    agentsDirs: [...DEFAULTS.agentsDirs],
    agents: { ...DEFAULTS.agents },
    effortProfiles: Object.fromEntries(
      Object.entries(DEFAULTS.effortProfiles).map(([key, profile]) => [key, { ...profile }]),
    ),
  };
}
