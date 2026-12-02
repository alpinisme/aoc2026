// Tests for puzzle → Markdown, against synthetic pages shaped like AoC's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { puzzleToMarkdown } from "./markdown.ts";

const URL_ = "https://adventofcode.com/2026/day/5";
const page = (inner: string) => `<html><main>${inner}</main></html>`;

test("keeps indentation inside example blocks", () => {
  const md = puzzleToMarkdown(page(`<article class="day-desc"><p>For example:</p><pre><code>    [D]
[N] [C]
 1   2
</code></pre></article>`), URL_);
  assert.match(md, /```\n    \[D\]\n\[N\] \[C\]\n 1   2\n```/);
});

test("escapes markdown characters in prose but not in code", () => {
  const md = puzzleToMarkdown(page(`<article class="day-desc"><p>Compute a*b_c with <code>x*y_z</code>.</p></article>`), URL_);
  assert.match(md, /Compute a\\\*b\\_c with `x\*y_z`\./);
});

test("links become absolute, lists become bullets, hover text becomes a footnote", () => {
  const md = puzzleToMarkdown(
    page(`<article class="day-desc"><p>See <a href="/2026/day/4">yesterday</a>.</p><ul><li>one <em>two</em></li><li>three</li></ul><p><span title="Hidden &amp; fun.">hover</span> me</p></article>`),
    URL_,
  );
  assert.match(md, /\[yesterday\]\(https:\/\/adventofcode\.com\/2026\/day\/4\)/);
  assert.match(md, /- one \*\*two\*\*\n- three/);
  assert.match(md, /hover\[\^1\] me/);
  assert.match(md, /\[\^1\]: Hidden & fun\./);
});

test("keeps answers already given, drops the rest of the page", () => {
  const md = puzzleToMarkdown(
    page(`<article class="day-desc"><h2>--- Day 5: X ---</h2><p>Body</p></article><p>Your puzzle answer was <code>42</code>.</p><p>You can also share this.</p>`),
    URL_,
  );
  assert.match(md, /^## --- Day 5: X ---\n\nBody\n\nYour puzzle answer was `42`\./);
  assert.doesNotMatch(md, /share/);
});
