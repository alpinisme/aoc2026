// Tests for example extraction, against a synthetic page shaped like an AoC puzzle.
// Run: npm run test:harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeHtml, extract } from "./puzzle.ts";

const article = (body: string) => `<article class="day-desc">${body}</article>`;

const page = `<main>
${article(`<h2>--- Day 3: Widget Sorting ---</h2>
<p>The elves have widgets.</p>
<p>For example:</p>
<pre><code>3   4
4   3
2   5
</code></pre>
<p>Something with <code>inline</code> code and an <em>emphasis</em>.</p>
<p>In this example, the total is <code><em>11</em></code>.</p>`)}
<p>Your puzzle answer was <code>1234</code>.</p>
${article(`<h2 id="part2">--- Part Two ---</h2>
<p>Now count differently. In the example above, the answer is <code><em>31</em></code>.</p>`)}
</main>`;

test("extracts title, example and both answers", () => {
  const ex = extract(page);
  assert.equal(ex.title, "Day 3: Widget Sorting");
  assert.equal(ex.parts.length, 2);
  assert.deepEqual(ex.parts[0]!.examples, ["3   4\n4   3\n2   5\n"]);
  assert.equal(ex.parts[0]!.answer, "11");
  assert.deepEqual(ex.parts[0]!.doubts, []);
  assert.deepEqual(ex.parts[1]!.examples, []);
  assert.equal(ex.parts[1]!.answer, "31");
});

test("prefers the block introduced as an example and flags ambiguity", () => {
  const ex = extract(
    article(`<p>Each line looks like this:</p><pre><code>a-b</code></pre>
<p>Here is a larger example:</p><pre><code>x&lt;y
<em>z</em>&amp;w
</code></pre><p>So the answer is <em><code>7</code></em>.</p>`),
  );
  assert.equal(ex.parts[0]!.examples[0], "x<y\nz&w\n");
  assert.equal(ex.parts[0]!.answer, "7");
  assert.equal(ex.parts[0]!.doubts.length, 1);
});

test("flags a missing answer", () => {
  const ex = extract(article(`<p>For example:</p><pre><code>1\n2\n</code></pre><p>No highlighted answer.</p>`));
  assert.match(ex.parts[0]!.doubts.join(), /no <code><em> answer/);
});

test("decodes entities and strips tags", () => {
  assert.equal(decodeHtml("&lt;<b>a</b>&gt; &#65;&#x42; &quot;"), '<a> AB "');
});

test("turns an examples list into one example per item", () => {
  const ex = extract(
    article(`<p>For example:</p><pre><code>abc
def
</code></pre><p>That gives <code><em>16</em></code>.</p>
<p>Here are a few more examples:</p>
<ul>
<li><code>roygbv</code> travels <code><em>11</em></code>.</li>
<li><code>a&lt;b</code> becomes <code>c</code>, which travels <code><em>30</em></code>.</li>
<li>No inline input here, only <code><em>99</em></code>.</li>
</ul>`),
  );
  const part = ex.parts[0]!;
  assert.deepEqual(part.examples, ["abc\ndef\n"]);
  // The block's answer is the last one before the list, not the list's last answer.
  assert.equal(part.answer, "16");
  assert.deepEqual(part.inline, [
    { input: "roygbv\n", answer: "11" },
    { input: "a<b\n", answer: "30" },
  ]);
});

test("older pages without highlighted answers: last <code> in each list item is the answer", () => {
  const ex = extract(
    article(`<ul>
<li><code>(())</code> and <code>()()</code> both result in floor <code>0</code>.</li>
<li><code>)))</code> results in floor <code>-3</code>.</li>
</ul>`),
  );
  const part = ex.parts[0]!;
  assert.deepEqual(
    part.inline.map(({ input, answer }) => [input, answer]),
    [["(())\n", "0"], ["()()\n", "0"], [")))\n", "-3"]],
  );
  assert.ok(part.inline.every((i) => i.doubt));
});
