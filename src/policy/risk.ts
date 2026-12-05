export const CRITICAL_PATHS = [
  "auth",
  "security",
  "payments",
  "secrets",
  "migrations",
  ".github/workflows",
  "Dockerfile",
];

export const ELEVATED_PATHS = [
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "tsconfig.json",
  "vite.config",
  "webpack.config",
  "deploy",
  "release",
  "publish",
];

export const DESTRUCTIVE_PATTERNS = [
  /rm\s+-rf(\s|$)/,
  /rm\s+-fr(\s|$)/,
  /git\s+reset\s+--hard(\s|$)/,
  /git\s+clean\s+-[a-z]*f/,
  /git\s+push\s+--force(\s|$)/,
  /drop\s+table/i,
];

export const DELIVERY_PATTERNS = [
  /git\s+push(\s|$)/,
  /gh\s+pr\s+create(\s|$)/,
  /npm\s+publish(\s|$)/,
  /pnpm\s+publish(\s|$)/,
  /terraform\s+apply(\s|$)/,
  /kubectl\s+apply(\s|$)/,
  /docker\s+push(\s|$)/,
];

export type Risk = "low" | "moderate" | "high";

function matchesPath(normalized: string, path: string): boolean {
  return (
    normalized === path ||
    normalized.startsWith(`${path}/`) ||
    normalized.includes(`/${path}/`) ||
    normalized.endsWith(`/${path}`)
  );
}

export function classifyRisk(file: string): Risk {
  const normalized = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (CRITICAL_PATHS.some((path) => matchesPath(normalized, path))) {
    return "high";
  }
  if (ELEVATED_PATHS.some((path) => matchesPath(normalized, path))) {
    return "moderate";
  }
  return "low";
}

export function isDestructive(command: string): boolean {
  return DESTRUCTIVE_PATTERNS.some((pattern) => pattern.test(command));
}

export function isDelivery(command: string): boolean {
  return DELIVERY_PATTERNS.some((pattern) => pattern.test(command));
}
