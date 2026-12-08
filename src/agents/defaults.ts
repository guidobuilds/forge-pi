/**
 * Default selection of the forge orchestrator agent (agents/forge.md).
 *
 * Consumed by src/prompts/compose.ts when rendering agents/*.md, so the
 * generated frontmatter and the runtime default cannot drift.
 */
export const ORCHESTRATOR_SELECTION = {
  model: "inherit",
  thinking: "high",
} as const;
