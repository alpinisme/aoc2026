// Deterministic extraction of example inputs and expected answers from a puzzle page.
//
// Heuristics (they hold on most days, and are flagged when unsure):
//   * Each part is an <article class="day-desc">.
//   * The example input is a <pre><code> block, usually right after a paragraph that says "example".
//   * The expected answer is the last <code><em>…</em></code> (or <em><code>…</code></em>) in the part.
//   * Part 2 usually reuses part 1's example; when it has its own block, that becomes a new example.
//   * "Here are a few more examples" lists: each <li> with an inline <code>input</code> and a
//     <code><em>answer</em></code> becomes its own example.

import fs from "node:fs";
import path from "node:path";
import { paths, readJson, writeJson } from "./config.ts";

export interface ExtractedPart {
  /** Candidate example inputs, best first. */
  examples: string[];
  /** Expected answer for the block example. */
  answer?: string;
  /** Small examples given inline in a list, each with its own answer. */
  inline: { input: string; answer: string; doubt?: string }[];
  /** Reasons the extraction might be wrong. */
  doubts: string[];
}

export interface Extracted {
  title?: string;
  parts: ExtractedPart[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENTITIES[e.toLowerCase()] ?? m;
    });
}

export function extract(html: string): Extracted {
  const titleMatch = /<h2>---\s*(.*?)\s*---<\/h2>/.exec(html);
  const articles = [...html.matchAll(/<article class="day-desc">([\s\S]*?)<\/article>/g)].map((m) => m[1]!);
  return { title: titleMatch ? decodeHtml(titleMatch[1]!) : undefined, parts: articles.map(extractPart) };
}

function extractPart(article: string): ExtractedPart {
  const doubts: string[] = [];
  const blocks: { text: string; score: number }[] = [];
  for (const m of article.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)) {
    const text = decodeHtml(m[1]!);
    const before = decodeHtml(article.slice(Math.max(0, m.index! - 400), m.index!));
    const lastSentence = before.slice(before.lastIndexOf("\n", before.length - 2) + 1);
    let score = 0;
    if (/for example|example/i.test(lastSentence)) score += 2;
    if (/example/i.test(before)) score += 1;
    if (text.split("\n").length >= 2) score += 1;
    blocks.push({ text: text.endsWith("\n") ? text : text + "\n", score });
  }
  // Stable sort keeps document order among equally scored blocks.
  const ranked = blocks.map((b, i) => ({ ...b, i })).sort((a, b) => b.score - a.score || a.i - b.i);
  if (blocks.length > 1) doubts.push(`${blocks.length} <pre> blocks in this part; picked the most example-like one`);

  const inline: ExtractedPart["inline"] = [];
  // Older puzzles (2015, early 2016) don't highlight answers at all.
  const highlighted = answersIn(article).length > 0;
  for (const li of article.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
    const item = li[1]!;
    if (highlighted) {
      const answer = answersIn(item).at(-1);
      // The input is the first inline <code> that isn't itself a highlighted answer.
      const input = /<code>([^<]+)<\/code>/.exec(item.replace(ANSWER, ""))?.[1];
      if (answer !== undefined && input !== undefined) inline.push({ input: decodeHtml(input) + "\n", answer });
    } else {
      // Unhighlighted: the last <code> is the answer, every earlier one an input ("X and Y both give Z").
      const codes = [...item.matchAll(/<code>([^<]+)<\/code>/g)].map((m) => decodeHtml(m[1]!));
      const doubt = "answers aren't highlighted on this page; guessed the list item's last <code> as the answer";
      for (const input of codes.slice(0, -1)) inline.push({ input: input + "\n", answer: codes.at(-1)!.trim(), doubt });
    }
  }

  // With an examples list, the last highlighted answer belongs to the list, so the block's answer
  // is the last one before the list starts.
  const listStart = inline.length ? article.search(/<ul>/) : -1;
  const answer = answersIn(listStart >= 0 ? article.slice(0, listStart) : article).at(-1);
  if (!answer && !inline.length) doubts.push("no <code><em> answer found");

  return { examples: ranked.filter((b) => b.score >= 2 || ranked.length === 1).map((b) => b.text), answer, inline, doubts };
}

const ANSWER = /<code><em>([^<]*)<\/em><\/code>|<em><code>([^<]*)<\/code><\/em>/g;
function answersIn(html: string): string[] {
  return [...html.matchAll(ANSWER)].map((m) => decodeHtml(m[1] ?? m[2]!).trim());
}

// ---------------------------------------------------------------------------
// Example store: data/examples/NN.json + data/examples/NN/<name>.txt

export interface Example {
  name: string;
  /** Expected answers; omit or null when the example doesn't apply to that part. */
  part1?: string | null;
  part2?: string | null;
  /** Extra settings for the example, e.g. { "size": "7" } when the real input uses 71. */
  params?: Record<string, string>;
  /** Set when the extractor was unsure; delete once you've checked the example. */
  verify?: string;
}

export interface ExampleFile {
  examples: Example[];
}

export function loadExamples(day: number): (Example & { input: string })[] {
  const file = readJson<ExampleFile>(paths.examplesJson(day), { examples: [] });
  return file.examples.flatMap((ex) => {
    const p = path.join(paths.exampleDir(day), `${ex.name}.txt`);
    return fs.existsSync(p) ? [{ ...ex, input: p }] : [];
  });
}

/**
 * Merge freshly extracted examples into the store without clobbering edits:
 * existing fields are never overwritten; only missing expectations are filled.
 * Returns human-readable notes about what changed.
 */
/** Merge extracted examples into data/examples. Returns what changed, and doubts about what was added. */
export function mergeExamples(day: number, extracted: Extracted): { notes: string[]; doubts: string[] } {
  const notes: string[] = [];
  const doubts: string[] = [];
  const file = readJson<ExampleFile>(paths.examplesJson(day), { examples: [] });
  const dir = paths.exampleDir(day);
  fs.mkdirSync(dir, { recursive: true });
  const inputOf = (ex: Example) => {
    try {
      return fs.readFileSync(path.join(dir, `${ex.name}.txt`), "utf8");
    } catch {
      return undefined;
    }
  };

  const addExample = (input: string): Example => {
    let n = file.examples.length + 1;
    while (file.examples.some((e) => e.name === String(n))) n++;
    const ex: Example = { name: String(n) };
    fs.writeFileSync(path.join(dir, `${ex.name}.txt`), input);
    file.examples.push(ex);
    notes.push(`added example ${ex.name} (${input.split("\n").length - 1} lines)`);
    return ex;
  };

  extracted.parts.forEach((part, idx) => {
    const key = idx === 0 ? "part1" : "part2";
    // Once a part has examples, re-fetching only fills in missing answers. It doesn't add examples
    // again, so ones you deleted or rewrote by hand stay gone.
    const settled = file.examples.some((ex) => ex[key] != null);
    for (const { input, answer, doubt } of part.inline) {
      const existing = file.examples.find((ex) => inputOf(ex) === input);
      if (!existing && settled) continue;
      const ex = existing ?? addExample(input);
      if (ex[key] == null) {
        ex[key] = answer;
        notes.push(`example ${ex.name}: ${key} expects ${answer}`);
        if (doubt) {
          ex.verify = [ex.verify, `part ${idx + 1}: ${doubt}`].filter(Boolean).join("; ");
          doubts.push(`example ${ex.name}, part ${idx + 1}: ${doubt}`);
        }
      }
    }
    let target: Example | undefined;
    const fresh = part.examples[0];
    if (fresh !== undefined) target = file.examples.find((ex) => inputOf(ex) === fresh);
    if (!target && idx === 1 && fresh === undefined) {
      // Part 2 with no new block: reuse the first example that has a part 1 answer.
      target = file.examples.find((ex) => ex.part1 != null) ?? file.examples[0];
    }
    if (!target && fresh !== undefined && !settled && part.answer !== undefined) target = addExample(fresh);
    if (!target) {
      if (!settled && !part.inline.length) notes.push(`part ${idx + 1}: no example found on the page; add one by hand`);
      return;
    }
    // Doubts only matter for an answer filled in just now: a note you've already deleted stays deleted.
    if (target[key] == null && part.answer !== undefined) {
      target[key] = part.answer;
      notes.push(`example ${target.name}: ${key} expects ${part.answer}`);
      if (part.doubts.length) {
        target.verify = [target.verify, ...part.doubts.map((d) => `part ${idx + 1}: ${d}`)].filter(Boolean).join("; ");
        for (const d of part.doubts) doubts.push(`example ${target.name}, part ${idx + 1}: ${d}`);
      }
    }
  });

  writeJson(paths.examplesJson(day), file);
  return { notes, doubts };
}
