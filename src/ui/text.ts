/**
 * Width budgeting helpers for Forge's ambient UI. Every collapsed line Forge
 * emits is bounded by RUN_ROW_BUDGET columns so a row never wraps in the
 * editor.
 *
 * Measurement delegates to the host's own width function: pi-tui's
 * `visibleWidth` (ANSI/OSC/APC stripping, grapheme segmentation, UAX#11 East
 * Asian Width and RGI emoji). Measuring with the very function the host uses
 * to lay out text guarantees `visibleLength(clamped) <= budget` holds BY THE
 * HOST MEASURE — our old approximate code-point table disagreed with it on
 * glyphs it did not tabulate (e.g. ⏳ U+23F3: table 1, host 2). The flat table
 * below survives only as a fallback for the (theoretical) case where the host
 * export is unavailable; it is deliberately not exported.
 */

import { visibleWidth as hostVisibleWidth } from "@earendil-works/pi-tui";

export const RUN_ROW_BUDGET = 72;

/**
 * FALLBACK ONLY (not exported). Pragmatic terminal-cell widths per code-point
 * range: `[start, end, cells]`, inclusive on both ends, first match wins. A
 * rough approximation of UAX#11 East Asian Width (W/F) plus the common emoji
 * presentation blocks — a flat table, no generated data; code points outside
 * every range count as 1 cell. Used only when pi-tui's `visibleWidth` is not
 * callable at runtime.
 */
const CELL_WIDTH_RANGES: ReadonlyArray<readonly [number, number, number]> = [
  // Zero-width: combining marks and the BOM render attached/invisible everywhere.
  [0x0300, 0x036f, 0], // combining diacritical marks
  [0xfeff, 0xfeff, 0], // BOM / zero-width no-break space
  // Format characters (ZWSP, ZWNJ, ZWJ, LRM/RLM) are invisible in most
  // terminals, but they sit inside multi-code-point emoji sequences whose
  // rendering differs per terminal; count them conservatively as 1 so a line
  // clamped by cellWidth never wraps anywhere.
  [0x200b, 0x200f, 1],
  // East Asian Wide / Fullwidth (UAX#11 W + F).
  [0x1100, 0x115f, 2], // Hangul Jamo
  [0x2e80, 0xa4cf, 2], // CJK radicals … Yi radicals
  [0xac00, 0xd7a3, 2], // Hangul syllables
  [0xf900, 0xfaff, 2], // CJK compatibility ideographs
  [0xfe30, 0xfe6f, 2], // CJK compatibility forms
  [0xff00, 0xff60, 2], // fullwidth forms
  [0xffe0, 0xffe6, 2], // fullwidth signs
  // Emoji blocks with wide presentation.
  [0x2600, 0x27bf, 2], // misc symbols + dingbats
  [0x1f300, 0x1f64f, 2], // misc symbols and pictographs
  [0x1f680, 0x1f6ff, 2], // transport and map symbols (🚀 🚗 …)
  [0x1f900, 0x1f9ff, 2], // supplemental symbols and pictographs
  [0x1fa70, 0x1faff, 2], // symbols and pictographs extended-A
];

function cellsOfCodePoint(cp: number): number {
  for (const [start, end, cells] of CELL_WIDTH_RANGES) {
    if (cp >= start && cp <= end) return cells;
  }
  return 1;
}

function fallbackCellWidth(text: string): number {
  let cells = 0;
  for (const ch of text) cells += cellsOfCodePoint(ch.codePointAt(0) ?? 0);
  return cells;
}

// Built from String.fromCharCode(27) so linters do not see a raw control
// character inside a regex literal.
const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "g");

/**
 * Measure a line in terminal cells with the host's own width function.
 * pi-tui's `visibleWidth` already strips ANSI/OSC/APC escape sequences
 * internally, so no pre-stripping is needed on the host path; the fallback
 * strips ANSI itself with the regex documented below. If the host export is
 * unavailable at runtime (the call throws), the flat table takes over.
 */
function measure(text: string): number {
  try {
    return hostVisibleWidth(text);
  } catch {
    return fallbackCellWidth(text.replace(ANSI_PATTERN, ""));
  }
}

/**
 * Visible width of a line in terminal CELLS, measured exactly as the host
 * measures it: ANSI escape sequences are stripped and the remaining text is
 * measured by pi-tui's `visibleWidth` (grapheme clusters; combining marks 0,
 * wide/fullwidth and RGI emoji 2, everything else per UAX#11).
 */
export function visibleLength(text: string): number {
  return measure(text);
}

/**
 * Clamp text to `budget` CELLS: collapse all whitespace runs to single spaces;
 * when the text fits, return it unchanged (a pre-existing trailing `…` is kept
 * — only actual truncation strips it). When it does not fit, drop a trailing
 * `…` so re-clamping never stacks them, then cut on code points while keeping
 * the result within `budget - 1` cells and append a single narrow `…` (itself
 * 1 cell). Never splits a surrogate pair at the cut point.
 */
export function clamp(text: string, budget: number): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (budget <= 0) return "";
  if (measure(oneLine) <= budget) return oneLine;
  let body = oneLine;
  while (body.endsWith("…")) body = body.slice(0, -1).trimEnd();
  if (measure(body) <= budget) return body;
  // Cut on code points (so a surrogate pair is never split) bounded by cells.
  const limit = budget - 1; // one cell reserved for the ellipsis
  let result = "";
  let used = 0;
  for (const ch of body) {
    const cells = measure(ch);
    if (used + cells > limit) break;
    result += ch;
    used += cells;
  }
  return `${result}…`;
}
