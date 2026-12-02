// Deterministic extraction of example inputs and expected answers from a puzzle page.
//
// Heuristics (they hold on most days, and are flagged when unsure):
//   * Each part is an <article class="day-desc">.
//   * The example input is a <pre><code> block, usually right after a paragraph that says "example".
//   * The expected answer is the last <code><em>…</em></code> (or <em><code>…</code></em>) in the part.
//   * Part 2 usually reuses part 1's example; when it has its own block, that becomes a new example.

import fs from "node:fs";
import path from "node:path";
import { paths, readJson, writeJson } from "./config.ts";

export interface ExtractedPart {
  /** Candidate example inputs, best first. */
  examples: string[];
  answer?: string;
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

  const answers = [...article.matchAll(/<code><em>([^<]*)<\/em><\/code>|<em><code>([^<]*)<\/code><\/em>/g)].map((m) => decodeHtml(m[1] ?? m[2]!));
  const answer = answers.at(-1)?.trim();
  if (!answer) doubts.push("no <code><em> answer found");

  return { examples: ranked.filter((b) => b.score >= 2 || ranked.length === 1).map((b) => b.text), answer, doubts };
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
export function mergeExamples(day: number, extracted: Extracted): string[] {
  const notes: string[] = [];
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

  extracted.parts.forEach((part, idx) => {
    const key = idx === 0 ? "part1" : "part2";
    let target: Example | undefined;
    const fresh = part.examples[0];
    if (fresh !== undefined) target = file.examples.find((ex) => inputOf(ex) === fresh);
    if (!target && idx === 1 && fresh === undefined) {
      // Part 2 with no new block: reuse the first example that has a part 1 answer.
      target = file.examples.find((ex) => ex.part1 != null) ?? file.examples[0];
    }
    if (!target && fresh !== undefined) {
      let n = file.examples.length + 1;
      while (file.examples.some((e) => e.name === String(n))) n++;
      target = { name: String(n) };
      fs.writeFileSync(path.join(dir, `${target.name}.txt`), fresh);
      file.examples.push(target);
      notes.push(`added example ${target.name} (${fresh.split("\n").length - 1} lines)`);
    }
    if (!target) {
      notes.push(`part ${idx + 1}: no example found on the page; add one by hand`);
      return;
    }
    if (target[key] == null && part.answer !== undefined) {
      target[key] = part.answer;
      notes.push(`example ${target.name}: ${key} expects ${part.answer}`);
    }
    if (part.doubts.length && target[key] === part.answer) {
      target.verify = [target.verify, ...part.doubts.map((d) => `part ${idx + 1}: ${d}`)].filter(Boolean).join("; ");
    }
  });

  writeJson(paths.examplesJson(day), file);
  return notes;
}
