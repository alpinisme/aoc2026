import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");

export interface Config {
  year: number;
  /** Number of puzzle days this year (AoC went to 12 days in 2025). */
  days: number;
  /** Languages `aoc new` scaffolds when none are named. */
  defaultLangs: string[];
  /** Contact info for the User-Agent header, as AoC asks automated tools to send (e.g. a repo URL or email). */
  contact: string;
}

let cached: Config | undefined;
export function config(): Config {
  if (!cached) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "aoc.config.json"), "utf8"));
    cached = { year: 2026, days: 12, defaultLangs: ["rust"], contact: "", ...raw };
  }
  return cached!;
}

export const pad2 = (day: number) => String(day).padStart(2, "0");

export const paths = {
  input: (day: number) => path.join(ROOT, "data/inputs", `${pad2(day)}.txt`),
  puzzle: (day: number) => path.join(ROOT, "data/puzzles", `${pad2(day)}.html`),
  puzzleMd: (day: number) => path.join(ROOT, "data/puzzles", `${pad2(day)}.md`),
  answers: (day: number) => path.join(ROOT, "data/answers", `${pad2(day)}.json`),
  examplesJson: (day: number) => path.join(ROOT, "data/examples", `${pad2(day)}.json`),
  exampleDir: (day: number) => path.join(ROOT, "data/examples", pad2(day)),
  profiles: path.join(ROOT, "profiles"),
};

/** Session cookie: $AOC_SESSION, ./.aoc-session, or ~/.config/aoc/session. */
export function session(): string | undefined {
  if (process.env.AOC_SESSION) return process.env.AOC_SESSION.trim();
  for (const p of [path.join(ROOT, ".aoc-session"), path.join(os.homedir(), ".config/aoc/session")]) {
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8").trim().replace(/^session=/, "");
  }
  return undefined;
}

/** Puzzles unlock at midnight US Eastern (UTC-5) on December `day`. */
export function unlockTime(day: number): Date {
  return new Date(Date.UTC(config().year, 11, day, 5, 0, 0));
}

export function latestUnlockedDay(): number | undefined {
  const { days } = config();
  let latest: number | undefined;
  for (let d = 1; d <= days; d++) if (unlockTime(d).getTime() <= Date.now()) latest = d;
  return latest;
}

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}
