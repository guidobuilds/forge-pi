export interface ForgeToolTextContent {
  type: "text";
  text: string;
}

/**
 * The result shape Pi expects from an extension tool. `content` is model-facing
 * and `details` is used by renderers and programmatic callers.
 *
 * Pi's interactive UI reads `result.content.filter(...)` for any tool without a
 * renderer, so returning a bare object crashes the session. Every Forge tool
 * must return this shape.
 */
export interface ForgeToolResult<T = unknown> {
  content: ForgeToolTextContent[];
  details: T;
}

function defaultText(details: unknown): string {
  if (details === undefined) return "";
  if (typeof details === "string") return details;
  try {
    return JSON.stringify(details, null, 2) ?? String(details);
  } catch {
    return String(details);
  }
}

/** Wrap a tool value in Pi's required content/details result shape. */
export function toolResult<T>(details: T, text?: string): ForgeToolResult<T> {
  return {
    content: [{ type: "text", text: text ?? defaultText(details) }],
    details,
  };
}
