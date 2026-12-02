// Talking to adventofcode.com: input/puzzle download and answer submission.
// Downloads are cached on disk and never repeated unless asked; nothing is
// fetched before the puzzle unlocks.

import fs from "node:fs";
import path from "node:path";
import { config, paths, session, unlockTime } from "./config.ts";
import { puzzleToMarkdown } from "./markdown.ts";
import { warn } from "./ui.ts";

const BASE = "https://adventofcode.com";

let warnedContact = false;
function headers(): Record<string, string> {
  const s = session();
  if (!s) throw new Error("No AoC session cookie. Put it in $AOC_SESSION, ./.aoc-session or ~/.config/aoc/session (see README).");
  const { contact } = config();
  if (!contact && !warnedContact && (warnedContact = true)) warn('Set "contact" in aoc.config.json (e.g. your repo URL); AoC asks automated tools to identify themselves.');
  return {
    cookie: `session=${s}`,
    "user-agent": `aoc-harness (node ${process.version}; personal)${contact ? ` contact: ${contact}` : ""}`,
  };
}

export function assertUnlocked(day: number) {
  const ms = unlockTime(day).getTime() - Date.now();
  if (ms > 0) throw new Error(`Day ${day} unlocks in ${formatWait(ms)}. Use --wait to sleep until then.`);
}

export function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return [h && `${h}h`, (h || m) && `${m}m`, `${r}s`].filter(Boolean).join(" ");
}

export async function waitForUnlock(day: number) {
  // Wait a couple of seconds past the unlock so the server is ready.
  const target = unlockTime(day).getTime() + 2000;
  while (Date.now() < target) {
    process.stdout.write(`\rDay ${day} unlocks in ${formatWait(target - Date.now())}   `);
    await new Promise((r) => setTimeout(r, Math.min(1000, target - Date.now())));
  }
  process.stdout.write("\n");
}

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`GET ${url}: ${res.status} ${res.statusText}${res.status === 400 || res.status === 500 ? " (is your session cookie still valid?)" : ""}`);
  return res.text();
}

/** Download the input once; later calls use the cached file. */
export async function fetchInput(day: number, force = false): Promise<string> {
  const file = paths.input(day);
  if (fs.existsSync(file) && !force) return file;
  assertUnlocked(day);
  const text = await get(`${BASE}/${config().year}/day/${day}/input`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

export const puzzleUrl = (day: number) => `${BASE}/${config().year}/day/${day}`;

/** Download the puzzle page (needed again after part 1 to see part 2), saving it as HTML and Markdown. */
export async function fetchPuzzle(day: number): Promise<string> {
  assertUnlocked(day);
  const html = await get(puzzleUrl(day));
  fs.mkdirSync(path.dirname(paths.puzzle(day)), { recursive: true });
  fs.writeFileSync(paths.puzzle(day), html);
  writePuzzleMarkdown(day, html);
  return html;
}

export function writePuzzleMarkdown(day: number, html: string): string {
  fs.writeFileSync(paths.puzzleMd(day), puzzleToMarkdown(html, puzzleUrl(day)));
  return paths.puzzleMd(day);
}

export type SubmitResult =
  | { kind: "correct" }
  | { kind: "wrong"; hint?: "low" | "high"; wait?: string }
  | { kind: "throttled"; wait?: string }
  | { kind: "already" }
  | { kind: "unknown"; text: string };

export async function submit(day: number, part: 1 | 2, answer: string): Promise<SubmitResult> {
  const res = await fetch(`${BASE}/${config().year}/day/${day}/answer`, {
    method: "POST",
    headers: { ...headers(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ level: String(part), answer }).toString(),
  });
  const html = await res.text();
  const main = /<main>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? html;
  const text = main.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const wait = /(?:you have|please wait) ([^.]*?)(?: left)? (?:to wait|before)/i.exec(text)?.[1];
  if (/that's the right answer/i.test(text)) return { kind: "correct" };
  if (/answer too recently/i.test(text)) return { kind: "throttled", wait };
  if (/not the right answer/i.test(text)) {
    return { kind: "wrong", hint: /too low/i.test(text) ? "low" : /too high/i.test(text) ? "high" : undefined, wait };
  }
  if (/don't seem to be solving the right level|already complete/i.test(text)) return { kind: "already" };
  return { kind: "unknown", text };
}
