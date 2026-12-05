import { fileURLToPath } from "node:url";

import { RESERVED_AGENT_NAMES } from "./schema.js";

export { RESERVED_AGENT_NAMES };

export const DEFAULT_BUILTIN_AGENTS_DIR = fileURLToPath(
  new URL("../../../agents", import.meta.url),
);
