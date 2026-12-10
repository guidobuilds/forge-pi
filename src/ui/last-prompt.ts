/**
 * The transient "forge:last" footer chip: while a turn runs, it points back at
 * the last user prompt; it clears when the turn (or the session) ends. It
 * never writes the "forge" key — that stays owned by forgeStatusLabel().
 */

import type { ForgeCommandContext, ForgeExtensionApi } from "../extension.js";
import { onSessionReset } from "../state/forge-session.js";
import { clamp } from "./text.js";

export const LAST_PROMPT_KEY = "forge:last";

/** First non-empty text line of a message's content, or undefined. */
export function firstTextLine(content: unknown): string | undefined {
  let text: string | undefined;
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    for (const block of content) {
      const item = block as { type?: unknown; text?: unknown };
      if (item?.type === "text" && typeof item.text === "string" && item.text.trim().length > 0) {
        text = item.text;
        break;
      }
    }
  }
  if (text === undefined) return undefined;
  const line = text.split("\n", 1)[0].trim();
  return line.length > 0 ? line : undefined;
}

interface MessageEndEvent {
  role?: unknown;
  content?: unknown;
}

/**
 * Register the chip on a host api. Every ui access is optional-chained, so a
 * host without a UI (RPC sessions) degrades to a no-op.
 */
export function registerLastPromptStatus(pi: ForgeExtensionApi): void {
  // The session-reset hook has no ctx, so remember the last context that
  // carried a ui and clear through it on shutdown.
  let lastCtx: ForgeCommandContext | undefined;
  const set = (ctx: ForgeCommandContext | undefined, value: string | undefined): void => {
    if (ctx) lastCtx = ctx;
    ctx?.ui?.setStatus?.(LAST_PROMPT_KEY, value);
  };

  pi.on("message_end", (event, ctx) => {
    const message = ((event ?? {}) as { message?: MessageEndEvent }).message ?? {};
    if (message.role !== "user") return undefined;
    const line = firstTextLine(message.content);
    if (line === undefined) return undefined;
    set(ctx, `↩ ${clamp(line, 40)}`);
    return undefined;
  });

  pi.on("agent_end", (_event, ctx) => {
    set(ctx, undefined);
    return undefined;
  });

  onSessionReset(() => {
    // The remembered ctx can be stale after a reload or session replacement;
    // a stale ui access throws. That must never abort resetForgeSession
    // before the "forge" key is cleared, so degrade to a no-op.
    try {
      lastCtx?.ui?.setStatus?.(LAST_PROMPT_KEY, undefined);
    } catch {
      // Stale context — nothing to clear through it.
    }
  });
}
