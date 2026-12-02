// Runner for the harness: node typescript/lib/run.ts <day> <part> [key=value ...] < input
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Params, type Solution } from "./aoc.ts";

const [dayArg, part = "all", ...rest] = process.argv.slice(2);
const file = path.join(import.meta.dirname, "../days", `day${String(dayArg).padStart(2, "0")}.ts`);
const solution = (await import(pathToFileURL(file).href)) as Solution<unknown>;
const params = new Params(new Map(rest.filter((a) => a.includes("=")).map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)])));
const input = fs.readFileSync(0, "utf8");

const report = (name: string, ns: bigint, answer?: unknown) =>
  process.stdout.write(`aoc\t${name}\t${ns}${answer === undefined ? "" : `\t${String(answer).replaceAll("\n", "\\n")}`}\n`);

let t = process.hrtime.bigint();
const parsed = solution.parse(input);
report("parse", process.hrtime.bigint() - t);

for (const p of ["1", "2"] as const) {
  if (part !== p && part !== "all") continue;
  t = process.hrtime.bigint();
  const answer = p === "1" ? solution.part1(parsed, params) : solution.part2(parsed, params);
  report(`part${p}`, process.hrtime.bigint() - t, answer);
}
