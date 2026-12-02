// What we know about the real answers: the accepted one, rejected ones, and
// the too-low/too-high bounds AoC gave us. Used to refuse pointless submissions
// and, once a part is solved, to regression-check every later run.

import { paths, readJson, writeJson } from "./config.ts";

export interface PartRecord {
  correct?: string;
  wrong: string[];
  /** Highest answer known to be too low. */
  low?: string;
  /** Lowest answer known to be too high. */
  high?: string;
}

export type DayRecord = Record<"1" | "2", PartRecord>;

const empty = (): PartRecord => ({ wrong: [] });

export function loadAnswers(day: number): DayRecord {
  const r = readJson<Partial<DayRecord>>(paths.answers(day), {});
  return { "1": { ...empty(), ...r["1"] }, "2": { ...empty(), ...r["2"] } };
}

export function saveAnswers(day: number, rec: DayRecord) {
  writeJson(paths.answers(day), rec);
}

const isInt = (s: string) => /^-?\d+$/.test(s);

/** Returns a reason not to submit, or undefined if the answer is worth trying. */
export function rejectReason(rec: PartRecord, answer: string): string | undefined {
  if (answer === "") return "the answer is empty";
  if (rec.correct !== undefined) return answer === rec.correct ? "already solved with this answer" : `already solved (correct answer was ${rec.correct})`;
  if (rec.wrong.includes(answer)) return `${answer} was already rejected`;
  if (isInt(answer)) {
    const n = BigInt(answer);
    if (rec.low !== undefined && n <= BigInt(rec.low)) return `${answer} is too low (≤ ${rec.low}, which AoC said was too low)`;
    if (rec.high !== undefined && n >= BigInt(rec.high)) return `${answer} is too high (≥ ${rec.high}, which AoC said was too high)`;
  }
  return undefined;
}

export function recordWrong(rec: PartRecord, answer: string, hint?: "low" | "high") {
  if (!rec.wrong.includes(answer)) rec.wrong.push(answer);
  if (!isInt(answer)) return;
  const n = BigInt(answer);
  if (hint === "low" && (rec.low === undefined || n > BigInt(rec.low))) rec.low = answer;
  if (hint === "high" && (rec.high === undefined || n < BigInt(rec.high))) rec.high = answer;
}
