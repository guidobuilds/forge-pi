# Pi UI gaps blocking a leaner Forge UI

Forge's ambient UI is deliberately minimal, but two Pi extension-API gaps force workarounds that add noise and indirection. This file specifies the API shapes we would need so the workarounds can be retired (and Forge slimmed back down) as soon as Pi ships them.

## FR-A — Per-role message rendering and footer data

**Problem.** Forge wants the last user prompt visible while a turn runs. Pi exposes no footer data channel for it, so Forge registers `message_end`/`agent_end` listeners and writes a synthetic `forge:last` status key, remembering a context so a session reset can clear it. This duplicates what the host already knows, races the host's own footer rendering, and is cleared by hand on shutdown.

**Request.**

```ts
interface MessageRenderContext {
  /** True when this message is the last one with its role in the session so far. */
  isLastOfRole: boolean;
  /** Zero-based index of this message among messages of the same role. */
  index: number;
  /** Total messages of the same role so far. */
  total: number;
}

interface ForgeExtensionApi {
  /**
   * Register a renderer for every message of a given role. The host calls it
   * with the message and a render context instead of forcing extensions to
   * re-derive "is this the last user message?" from raw event streams.
   */
  registerRoleRenderer(
    role: "user" | "assistant" | string,
    renderer: (message: Message, context: MessageRenderContext) => void,
  ): void;

  /**
   * Host-maintained footer data. The host recomputes it per turn and hands it
   * to extensions/footer renderers — no event listeners, no synthetic keys.
   */
  footerData: {
    /** Full text of the last user prompt (or undefined before the first one). */
    lastUserPrompt?: string;
    /** The role of the turn currently in flight, if any. */
    activeTurnRole?: "user" | "assistant";
  };
}
```

**Workaround it retires.** The entire `forge:last` chip in `src/ui/last-prompt.ts`: the `message_end` role filter, the `agent_end` clear, the remembered context for `onSessionReset`, and the synthetic `forge:last` status key. With `footerData.lastUserPrompt` the chip becomes a pure rendering of host data, and FR-B's collapsed transcript group can show the same prompt inline without a footer entry at all.

## FR-B — Collapsible transcript groups

**Problem.** Forge already emits a fixed compact shape for dispatch blocks and run rows, but the host transcript renders every streamed partial as its own block and offers no grouping, so Forge caps the rows it emits (`5` in streaming, `3` in the widget) and re-renders the whole block on `Ctrl+O`. The collapsed/expanded flip is observable: Pi re-invokes `renderCall` with the new `expanded` value on every flip (`node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/components/tool-execution.js:235`, `setExpanded` → `updateDisplay` → `callRenderer`, alongside the result renderer). Forge briefly duplicated the task lines into `renderResult` as a belt-and-suspenders fallback for hosts that did not; once the re-invocation was confirmed that duplication only printed every prompt twice, and it was removed.

**Request.**

```ts
interface TranscriptGroupSpec<T> {
  /** Stable group id, e.g. "forge-dispatch". */
  id: string;
  /**
   * Decides which transcript items belong to this group (a tool call id, a
   * message range, or a predicate over items).
   */
  match: (item: TranscriptItem, context: TranscriptContext) => boolean;
  /** Render the collapsed summary line(s) for the whole group. */
  summarize: (items: TranscriptItem[], expanded: boolean) => string[];
  /** Whether the group starts collapsed (default true). */
  defaultVisible?: boolean;
  /** Where the summary renders relative to the grouped items. */
  position: "above" | "below" | "replace";
}

interface ForgeExtensionApi {
  /**
   * Register a collapsible transcript group. The host owns the collapsed /
   * expanded state (Ctrl+O), re-invokes `summarize` and the group's item
   * renderers on every flip, and guarantees renderer re-invocation.
   */
  registerTranscriptGroup<T>(spec: TranscriptGroupSpec<T>): void;
}
```

**Workaround it retires.** The N-row caps and `… +N more` markers in `formatRunRows`/`formatDispatchTasks` (the host could scroll/collapse instead of Forge truncating) and the throttled whole-block re-emit loop in the dispatch tool — the host would fold the streamed partials into one group and re-render only the affected part on expand.
