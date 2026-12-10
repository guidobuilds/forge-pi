import assert from "node:assert/strict";
import test from "node:test";

import { visibleWidth } from "@earendil-works/pi-tui";

import { RUN_ROW_BUDGET, clamp, visibleLength } from "../src/ui/text.js";

test("RUN_ROW_BUDGET is the 72-column ambient budget", () => {
  assert.equal(RUN_ROW_BUDGET, 72);
});

test("clamp collapses whitespace and trims", () => {
  assert.equal(clamp("  hello \n\t world  ", 72), "hello world");
  assert.equal(clamp("a   b\n\nc", 72), "a b c");
});

test("clamp fits short text without an ellipsis", () => {
  assert.equal(clamp("hello", 5), "hello");
  assert.equal(clamp("hello", 10), "hello");
});

test("clamp keeps a pre-existing ellipsis when the text fits (advisory B)", () => {
  // Only actual truncation strips/rewrites a trailing '…'; a short string that
  // happens to end in '…' must survive untouched.
  assert.equal(clamp("abc…", 10), "abc…");
  assert.equal(clamp("abc…", 4), "abc…");
});

test("clamp appends a single ellipsis INSIDE the budget", () => {
  const out = clamp("abcdef", 4);
  assert.equal(out, "abc…");
  assert.equal([...out].length, 4);
  assert.ok(out.endsWith("…"));
  assert.equal((out.match(/…/g) ?? []).length, 1);
});

test("clamp never splits a surrogate pair", () => {
  // "😀" is a surrogate pair; a naive cut at 3 code units would split it.
  // The cut is cell-bounded: a (1 cell) + ellipsis (1 cell) — the emoji no
  // longer fits, so the result is shorter but never broken.
  const text = "a😀b😀c";
  const out = clamp(text, 3);
  assert.equal(out, "a…");
  assert.ok(visibleWidth(out) <= 3);
  assert.equal([...out].length, 2);
});

test("clamp only rewrites a trailing ellipsis when it actually truncates", () => {
  // Advisory B: a fitting string keeps its trailing ellipsis untouched.
  assert.equal(clamp("abc…", 10), "abc…");
  assert.equal(clamp("abcdef…", 4), "abc…");
});

test("clamp with a zero budget yields an empty string", () => {
  assert.equal(clamp("anything", 0), "");
});

test("visibleLength strips ANSI escapes and counts cells", () => {
  assert.equal(visibleLength("\x1b[31mred\x1b[0m"), 3);
  assert.equal(visibleLength("a😀b"), 4); // the emoji is 2 cells
  assert.equal(visibleLength(""), 0);
});

test("visibleLength measures terminal CELLS, not code points (FIX 2)", () => {
  // One wide code point = 2 cells.
  assert.equal(visibleLength("a汉b"), 4);
  assert.equal(visibleLength("a😀b"), 4);
  assert.equal(visibleLength("ファイル"), 8);
  assert.equal(visibleLength("🎉🎉"), 4);
  // The host segments graphemes, so combining marks and zero-width format
  // characters (ZWSP, ZWJ, BOM) add no cells at all.
  assert.equal(visibleLength("e\u0301"), 1); // e + combining acute
  assert.equal(visibleLength("a\u200bb\ufeffc"), 3);
  // Latin text stays 1 cell per character.
  assert.equal(visibleLength("hello world"), 11);
});

test("visibleLength delegates to the HOST measure (FIX 1: pi-tui visibleWidth)", () => {
  // The host tabulates glyphs our old flat table missed: ⏳ (U+23F3, misc
  // technical) measured 1 under the table but 2 under the host — the very
  // defect every active row tripped over. Assert against the host function
  // itself so any future divergence fails here first.
  for (const glyph of ["⏳", "⭐", "🚀", "🎉", "👨‍👩‍👧‍👦", "汉", "！"]) {
    assert.equal(visibleLength(glyph), visibleWidth(glyph), `glyph: ${glyph}`);
  }
  assert.equal(visibleWidth("⏳"), 2);
  assert.equal(visibleWidth("⭐"), 2);
  assert.equal(visibleWidth("👨‍👩‍👧‍👦"), 2); // ZWJ family = one wide cluster
  assert.equal(visibleLength("\x1b[1m⏳⏳\x1b[0m"), 4); // ANSI stripped, host-measured
});

test("clamp truncates on HOST CELLS: tricky glyphs never exceed the budget (FIX 1)", () => {
  // 100 CJK code points = 200 cells; clamping to 72 must give ≤ 72 cells.
  const out = clamp("汉".repeat(100), 72);
  assert.ok(visibleWidth(out) <= 72, `cells: ${visibleWidth(out)}`);
  assert.equal(visibleWidth(out), 71); // 35 wide chars (70) + 1-cell ellipsis
  assert.ok(out.endsWith("…"));
  // An odd budget still lands within the budget.
  const odd = clamp("汉".repeat(100), 71);
  assert.equal(visibleWidth(odd), 71);
  // Emoji rows stay bounded too.
  const emoji = clamp("🎉".repeat(60), 72);
  assert.equal(visibleWidth(emoji), 71);
  // Mixed text cuts between graphemes, never mid-surrogate-pair.
  assert.equal(visibleWidth(clamp("a😀b😀c", 4)), 4);
  // The hourglass glyph (2 host cells, 1 in the old table) is clamped by the
  // host measure: 40 ⏳ = 80 cells → 35 glyphs + ellipsis.
  const hourglass = clamp("⏳".repeat(40), 72);
  assert.equal(visibleWidth(hourglass), 71);
  // Star emoji (also 2 host cells, missed by the old table's U+2B50 gap).
  assert.equal(visibleWidth(clamp("⭐".repeat(40), 72)), 71);
});

test("RUN_ROW_BUDGET holds BY THE HOST MEASURE for every clamped sample (FIX 1)", () => {
  const samples = [
    "⏳".repeat(40),
    "⭐".repeat(40),
    "汉".repeat(100),
    "🚀".repeat(40),
    "👨‍👩‍👧‍👦".repeat(40),
    "a\u200bb\ufeffc".repeat(30),
    "e\u0301".repeat(80),
  ];
  for (const s of samples) {
    const out = clamp(s, RUN_ROW_BUDGET);
    assert.ok(visibleWidth(out) <= RUN_ROW_BUDGET, `host cells: ${visibleWidth(out)} — ${out}`);
  }
});
