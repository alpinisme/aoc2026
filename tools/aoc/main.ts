// aoc: Advent of Code harness. Run `./aoc help`.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadAnswers, recordWrong, rejectReason, saveAnswers, type PartRecord } from "./answers.ts";
import { ROOT, config, latestUnlockedDay, pad2, paths, unlockTime } from "./config.ts";
import { BuildError, LANGS, findLang, langsWithDay, type BuildMode, type Lang } from "./langs.ts";
import { assertUnlocked, fetchInput, fetchPuzzle, formatWait, puzzleUrl, submit, waitForUnlock, writePuzzleMarkdown } from "./net.ts";
import { extract, loadExamples, mergeExamples } from "./puzzle.ts";
import { failureReason, runParts, runSolution, type Part, type RunResult } from "./runner.ts";
import { bad, c, confirm, fmtBytes, fmtNs, ok, table, warn } from "./ui.ts";

const HELP = `${c.bold("aoc")} — Advent of Code harness ${c.dim(`(year ${config().year}, ${config().days} days)`)}

${c.bold("Puzzle night")}
  aoc new [day] [langs...] [--wait]   create solution files, download input + puzzle, extract examples
  aoc watch [day] [lang]              rebuild + test examples + run input on every save
  aoc submit [day] [part] [lang] [-y] run, check against known-wrong answers, confirm, submit
  aoc open [day]                      open the puzzle in your browser
  aoc puzzle [day] [--print]          the puzzle as Markdown (data/puzzles/NN.md), from the cached page

${c.bold("Running")}
  aoc run [day] [lang|all] [-p 1|2]   examples, then the real input (timings + peak memory)
      [-i file]                       run this file instead, skipping examples and answer checks (also for watch)
  aoc test [day] [lang|all] [-p 1|2]  examples only
  aoc fetch [day] [--force]           re-download the puzzle page (merges new examples; --force re-downloads input too)

${c.bold("Performance")}
  aoc bench [day] [langs...|all] [-n 10] [--hyperfine]   median timings across runs and languages
  aoc profile [day] [lang] [--heap] [--save]              CPU (or heap) profile with each language's tooling

${c.bold("Other")}
  aoc status                          stars, solutions and examples per day
  aoc help

Day defaults to the latest unlocked day; lang defaults to the one solution that exists for the day,
else the first of "defaultLangs" in aoc.config.json. Languages: ${LANGS.map((l) => l.name + (l.aliases.length ? ` (${l.aliases.join(", ")})` : "")).join(", ")}.
Set AOC_VERBOSE=1 to see build output (warnings) even when builds succeed.`;

// ---------------------------------------------------------------------------
// argument handling

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    part: { type: "string", short: "p" },
    n: { type: "string", short: "n" },
    wait: { type: "boolean" },
    yes: { type: "boolean", short: "y" },
    heap: { type: "boolean" },
    save: { type: "boolean" },
    force: { type: "boolean" },
    hyperfine: { type: "boolean" },
    print: { type: "boolean" },
    input: { type: "string", short: "i" },
    help: { type: "boolean", short: "h" },
  },
});

const [command = "help", ...rest] = positionals;
const numbers = rest.filter((a) => /^\d+$/.test(a)).map(Number);
const langNames = rest.filter((a) => !/^\d+$/.test(a));
for (const name of langNames) if (name !== "all" && !findLang(name)) die(`unknown language "${name}" (known: ${LANGS.map((l) => l.name).join(", ")})`);

function die(msg: string): never {
  console.error(c.red(msg));
  process.exit(1);
}

function pickDay(): number {
  const day = numbers[0] ?? latestUnlockedDay();
  if (day === undefined) die(`no day given and no ${config().year} puzzle has unlocked yet (day 1 unlocks in ${formatWait(unlockTime(1).getTime() - Date.now())})`);
  if (day < 1 || day > 25) die(`day ${day} is out of range`);
  if (day > config().days) warn(`day ${day} is past "days": ${config().days} in aoc.config.json`);
  return day;
}

/** Languages to act on: named ones, "all" (every language with a solution), or the default. */
function pickLangs(day: number, { many }: { many: boolean }): Lang[] {
  const existing = langsWithDay(day);
  if (langNames.includes("all")) {
    if (!existing.length) die(`no solutions for day ${day} yet; try: aoc new ${day}`);
    return existing;
  }
  if (langNames.length) {
    const langs = langNames.map((n) => findLang(n)!);
    return many ? langs : langs.slice(0, 1);
  }
  if (existing.length === 1) return existing;
  const preferred = config().defaultLangs.map((n) => findLang(n)).filter((l): l is Lang => !!l);
  const chosen = preferred.find((l) => existing.includes(l)) ?? existing[0];
  if (!chosen) die(`no solution for day ${day} yet; try: aoc new ${day}`);
  return [chosen];
}

/** --input, resolved against the directory aoc was run from. */
const inputFile = flags.input === undefined ? undefined : path.resolve(flags.input);
if (inputFile !== undefined && !fs.existsSync(inputFile)) die(`no such input file: ${flags.input}`);

function pickPart(): Part {
  const p = flags.part ?? "all";
  if (p !== "1" && p !== "2" && p !== "all") die(`--part must be 1 or 2`);
  return p;
}

// ---------------------------------------------------------------------------
// building and evaluating a solution

async function build(lang: Lang, day: number, mode: BuildMode = "release"): Promise<string[] | undefined> {
  if (!fs.existsSync(lang.source(day))) {
    console.log(c.red(`no ${lang.name} solution for day ${day} (${path.relative(ROOT, lang.source(day))}); try: aoc new ${day} ${lang.name}`));
    return undefined;
  }
  const t = performance.now();
  process.stdout.write(c.dim(`building ${lang.name}…`));
  try {
    const cmd = await lang.build(day, mode);
    process.stdout.write(c.dim(` ${((performance.now() - t) / 1000).toFixed(1)}s\n`));
    return cmd;
  } catch (e) {
    process.stdout.write("\n");
    if (e instanceof BuildError) {
      console.log(e.message);
      console.log(c.red(`✗ ${lang.name} build failed`));
      return undefined;
    }
    throw e;
  }
}

/** Remove the crash boilerplate a `todo` leaves on stderr, keeping your own debug prints. */
function cleanStderr(r: RunResult): string {
  const lines = r.stderr.split("\n");
  if (failureReason(r) === "todo") {
    const i = lines.findIndex((l) => /panicked at|\[ROC CRASHED\]|: todo$|^Error: todo|^file:\/\/.*:\d+$/.test(l));
    if (i >= 0) lines.length = i;
  }
  return lines.join("\n").trim();
}

function showOutput(r: RunResult, indent: string) {
  for (const line of r.output) console.log(c.dim(`${indent}│ ${line}`));
  const err = cleanStderr(r);
  if (err) for (const line of err.split("\n")) console.log(c.dim(`${indent}┊ ${line}`));
}

function verdict(r: RunResult, part: "1" | "2", expected: string | undefined | null, known?: PartRecord): { text: string; pass?: boolean } {
  const res = r.parts[part];
  if (r.aborted) return { text: c.dim("cancelled") };
  if (!res) {
    const why = failureReason(r);
    return why === "todo" ? { text: c.dim("todo") } : { text: `${bad} ${c.red(why)}`, pass: false };
  }
  const shown = c.bold(res.answer || '""');
  if (expected != null) {
    return res.answer === expected
      ? { text: `${ok} ${shown}`, pass: true }
      : { text: `${bad} ${shown} ${c.red(`expected ${expected}`)}`, pass: false };
  }
  if (known?.correct !== undefined) {
    return res.answer === known.correct
      ? { text: `${ok} ${shown} ${c.dim("(accepted answer)")}`, pass: true }
      : { text: `${bad} ${shown} ${c.red(`accepted answer was ${known.correct}`)}`, pass: false };
  }
  const why = known && rejectReason(known, res.answer);
  return { text: `${shown}${why ? c.yellow(`  ⚠ ${why}`) : ""}` };
}

interface Evaluation {
  examplesPass: boolean;
  examplesRan: number;
  input?: RunResult;
}

async function runExamples(cmd: string[], day: number, part: Part, signal?: AbortSignal): Promise<{ pass: boolean; ran: number }> {
  const examples = loadExamples(day);
  let pass = true;
  let ran = 0;
  if (!examples.length) {
    console.log(c.yellow(`  no examples for day ${day} (add them in ${path.relative(ROOT, paths.examplesJson(day))})`));
    return { pass, ran };
  }
  const rows: string[][] = [];
  for (const ex of examples) {
    const parts = (["1", "2"] as const).filter((p) => (part === "all" || part === p) && ex[`part${p}`] != null);
    if (!parts.length) continue;
    const r = await runParts(cmd, ex.input, { part: parts.length === 2 ? "all" : parts[0]!, params: ex.params, signal });
    if (r.aborted) return { pass: false, ran };
    for (const p of parts) {
      const v = verdict(r, p, ex[`part${p}`]);
      if (v.pass !== true) pass = false;
      ran++;
      rows.push([`  ${c.cyan(`example ${ex.name}`)}`, `part ${p}`, v.text, c.dim(fmtNs(r.parts[p]?.ns))]);
    }
    if (rows.length) {
      console.log(table(rows.splice(0)));
      showOutput(r, "    ");
    }
    if (ex.verify) console.log(c.yellow(`    ⚠ example ${ex.name} was extracted automatically and needs checking: ${ex.verify}`));
  }
  return { pass, ran };
}

/** Run the real input, or `file` (from --input) in its place: no fetching and no known-answer checks. */
async function runInput(cmd: string[], day: number, part: Part, signal?: AbortSignal, file?: string): Promise<RunResult | undefined> {
  if (file === undefined && !fs.existsSync(paths.input(day))) {
    try {
      await fetchInput(day);
    } catch (e) {
      console.log(c.yellow(`  no input: ${(e as Error).message}`));
      return undefined;
    }
  }
  const known = file === undefined ? loadAnswers(day) : undefined;
  const r = await runParts(cmd, file ?? paths.input(day), { part, measureMemory: true, signal });
  if (r.aborted) return r;
  const rel = file === undefined ? "" : path.relative(ROOT, file);
  const label = file === undefined ? "input" : rel.startsWith("..") ? path.basename(file) : rel;
  const rows = [[`  ${c.magenta(label)}`, "parse", "", c.dim(fmtNs(r.parseNs))]];
  for (const p of ["1", "2"] as const) {
    if (part !== "all" && part !== p) continue;
    rows.push(["", `part ${p}`, verdict(r, p, undefined, known?.[p]).text, c.dim(fmtNs(r.parts[p]?.ns))]);
  }
  console.log(table(rows));
  showOutput(r, "    ");
  console.log(c.dim(`  wall ${r.wallMs.toFixed(0)}ms · peak RSS ${fmtBytes(r.peakRssBytes)}`));
  return r;
}

async function evaluate(lang: Lang, day: number, part: Part, opts: { input: boolean; signal?: AbortSignal }): Promise<Evaluation | undefined> {
  console.log(c.bold(`Day ${day} · ${lang.name}`));
  const cmd = await build(lang, day);
  if (!cmd || opts.signal?.aborted) return undefined;
  if (inputFile !== undefined) {
    const input = await runInput(cmd, day, part, opts.signal, inputFile);
    return { examplesPass: true, examplesRan: 0, input };
  }
  const ex = await runExamples(cmd, day, part, opts.signal);
  const input = opts.input && !opts.signal?.aborted ? await runInput(cmd, day, part, opts.signal) : undefined;
  return { examplesPass: ex.pass, examplesRan: ex.ran, input };
}

// ---------------------------------------------------------------------------
// commands

async function fetchAndExtract(day: number) {
  const html = await fetchPuzzle(day);
  const extracted = extract(html);
  if (extracted.title) console.log(c.bold(extracted.title));
  console.log(`  puzzle: ${path.relative(ROOT, paths.puzzleMd(day))}`);
  const { notes, doubts } = mergeExamples(day, extracted);
  for (const n of notes) console.log(`  ${n}`);
  for (const d of doubts) warn(`${d} — check ${path.relative(ROOT, paths.examplesJson(day))}`);
  return extracted;
}

async function cmdNew() {
  const day = numbers[0] ?? latestUnlockedDay() ?? (flags.wait ? 1 : pickDay());
  const langs = langNames.length ? pickLangs(day, { many: true }) : config().defaultLangs.map((n) => findLang(n) ?? die(`unknown language in defaultLangs: ${n}`));
  console.log(c.bold(`Day ${day}`));
  for (const lang of langs) lang.scaffold(day);

  if (unlockTime(day).getTime() > Date.now()) {
    if (!flags.wait) {
      console.log(c.yellow(`day ${day} unlocks in ${formatWait(unlockTime(day).getTime() - Date.now())}; run with --wait to download it then`));
      return;
    }
    await waitForUnlock(day);
  }
  try {
    const input = await fetchInput(day);
    const lines = fs.readFileSync(input, "utf8").split("\n");
    console.log(`  input: ${path.relative(ROOT, input)} ${c.dim(`(${lines.length - 1} lines; first: ${JSON.stringify(lines[0]!.slice(0, 60))})`)}`);
    await fetchAndExtract(day);
  } catch (e) {
    console.log(c.red((e as Error).message));
  }
  for (const ex of loadExamples(day).slice(0, 1)) {
    const text = fs.readFileSync(ex.input, "utf8").split("\n");
    console.log(c.dim(text.slice(0, 8).map((l) => `    ${l}`).join("\n") + (text.length > 9 ? "\n    …" : "")));
  }
  console.log(`\n${c.dim("next:")} aoc watch ${day} ${langs[0]?.name ?? ""}   ${c.dim(`https://adventofcode.com/${config().year}/day/${day}`)}`);
}

async function cmdFetch() {
  const day = pickDay();
  assertUnlocked(day);
  const input = await fetchInput(day, flags.force);
  console.log(`  input: ${path.relative(ROOT, input)}`);
  await fetchAndExtract(day);
}

async function cmdRun(withInput: boolean) {
  const day = pickDay();
  let failed = false;
  for (const lang of pickLangs(day, { many: true })) {
    const ev = await evaluate(lang, day, pickPart(), { input: withInput });
    if (!ev || !ev.examplesPass) failed = true;
    console.log();
  }
  process.exitCode = failed ? 1 : 0;
}

async function cmdWatch() {
  const day = pickDay();
  const [lang] = pickLangs(day, { many: false });
  const part = pickPart();
  let controller: AbortController | undefined;
  let running: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;

  const go = async () => {
    controller?.abort();
    await running;
    controller = new AbortController();
    const signal = controller.signal;
    console.clear();
    running = (async () => {
      try {
        await evaluate(lang!, day, part, { input: true, signal });
      } catch (e) {
        console.log(c.red(String(e)));
      }
      if (!signal.aborted) console.log(c.dim(`\nwatching ${lang!.watch.map((d) => path.relative(ROOT, d)).join(", ")} and the examples… (ctrl-c to quit)`));
    })();
  };
  const trigger = (file: string | null) => {
    if (file && /(^|\/)(target|build|dist-newstyle|dist-prof)(\/|$)|~$|\.swp$|4913$/.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(go, 150);
  };
  for (const dir of [...lang!.watch, path.dirname(inputFile ?? paths.examplesJson(day))]) {
    if (fs.existsSync(dir)) fs.watch(dir, { recursive: true }, (_e, f) => trigger(f));
  }
  await go();
}

async function cmdSubmit() {
  const day = pickDay();
  const [lang] = pickLangs(day, { many: false });
  const answers = loadAnswers(day);
  const partNum = Number(flags.part ?? numbers[1] ?? (answers["1"].correct === undefined ? 1 : 2));
  if (partNum !== 1 && partNum !== 2) die("part must be 1 or 2");
  const part = String(partNum) as "1" | "2";
  const rec = answers[part];
  if (rec.correct !== undefined) {
    console.log(`${ok} day ${day} part ${part} is already solved: ${c.bold(rec.correct)}`);
    return;
  }

  console.log(c.bold(`Day ${day} · ${lang!.name} · submitting part ${part}`));
  const cmd = await build(lang!, day);
  if (!cmd) process.exit(1);
  const ex = await runExamples(cmd, day, part);
  if (!ex.pass && !(await confirm(c.yellow("examples don't pass; submit anyway?"), false))) return;
  if (ex.ran === 0) warn(`no example checked part ${part}`);

  const r = await runInput(cmd, day, part);
  const answer = r?.parts[part]?.answer;
  if (answer === undefined) die("no answer to submit");
  const why = rejectReason(rec, answer);
  if (why) die(`not submitting: ${why}`);
  if (!flags.yes && !(await confirm(`submit ${c.bold(answer)} for day ${day} part ${part}?`, true))) return;

  const res = await submit(day, partNum, answer);
  switch (res.kind) {
    case "correct":
      rec.correct = answer;
      saveAnswers(day, answers);
      console.log(c.green(`⭐ correct! day ${day} part ${part}`));
      if (part === "1") {
        console.log(c.dim("fetching part 2…"));
        await fetchAndExtract(day);
        console.log(`${c.dim("next:")} aoc watch ${day} ${lang!.name}`);
      } else console.log(c.green(`⭐⭐ day ${day} complete`));
      break;
    case "wrong":
      recordWrong(rec, answer, res.hint);
      saveAnswers(day, answers);
      console.log(`${bad} ${c.red(`wrong${res.hint ? ` (too ${res.hint})` : ""}`)}${res.wait ? c.dim(` · wait ${res.wait} before retrying`) : ""}`);
      process.exitCode = 1;
      break;
    case "throttled":
      console.log(c.yellow(`submitted too recently${res.wait ? `; ${res.wait} left to wait` : ""} (nothing was recorded)`));
      process.exitCode = 1;
      break;
    case "already":
      console.log(c.yellow("AoC says this part is already solved (or locked). Recording nothing; check the site."));
      break;
    case "unknown":
      console.log(c.yellow(`unrecognized response:\n${res.text.slice(0, 500)}`));
      process.exitCode = 1;
  }
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : NaN;
};

async function cmdBench() {
  const day = pickDay();
  const langs = langNames.length ? pickLangs(day, { many: true }) : langsWithDay(day);
  if (!langs.length) die(`no solutions for day ${day}`);
  await fetchInput(day);
  const n = Number(flags.n ?? 10);
  const cmds: [Lang, string[]][] = [];
  for (const lang of langs) {
    const cmd = await build(lang, day);
    if (cmd) cmds.push([lang, cmd]);
  }

  if (flags.hyperfine) {
    const args = ["--warmup", "2", "--min-runs", String(n), "-N", "--input", paths.input(day)];
    for (const [lang, cmd] of cmds) args.push("-n", lang.name, [...cmd, "all"].map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" "));
    await new Promise((resolve) => spawn("hyperfine", args, { stdio: "inherit" }).on("close", resolve).on("error", (e) => (console.log(c.red(`hyperfine: ${e.message}`)), resolve(1))));
    return;
  }

  const rows = [["", "parse", "part 1", "part 2", "total", "wall", "peak RSS", "answers"].map((h) => c.bold(h))];
  for (const [lang, cmd] of cmds) {
    process.stdout.write(`\r\x1b[2K${c.dim(`running ${lang.name} ×${n}…`)}`);
    const runs: RunResult[] = [];
    await runSolution(cmd, paths.input(day), { part: "all" }); // warm-up (disk cache, JIT-free first run)
    for (let i = 0; i < n; i++) runs.push(await runSolution(cmd, paths.input(day), { part: "all", measureMemory: true }));
    const parse = median(runs.map((r) => r.parseNs ?? NaN));
    const p1 = median(runs.map((r) => r.parts["1"]?.ns ?? NaN));
    const p2 = median(runs.map((r) => r.parts["2"]?.ns ?? NaN));
    const last = runs.at(-1)!;
    const known = loadAnswers(day);
    const answers = (["1", "2"] as const)
      .map((p) => {
        const a = last.parts[p]?.answer;
        if (a === undefined) return c.dim("—");
        return known[p].correct === undefined ? a : a === known[p].correct ? c.green(a) : c.red(a);
      })
      .join(" / ");
    rows.push([
      c.bold(lang.name),
      fmtNs(parse),
      fmtNs(p1),
      fmtNs(p2),
      fmtNs([parse, p1, p2].filter((x) => !Number.isNaN(x)).reduce((a, b) => a + b, 0)),
      `${median(runs.map((r) => r.wallMs)).toFixed(1)}ms`,
      fmtBytes(Math.max(...runs.map((r) => r.peakRssBytes ?? 0)) || undefined),
      answers,
    ]);
  }
  process.stdout.write("\r\x1b[2K");
  console.log(`${c.bold(`Day ${day}`)} ${c.dim(`median of ${n} runs; parse/part times measured in-process, wall includes startup`)}`);
  console.log(table(rows));
}

async function cmdProfile() {
  const day = pickDay();
  const [lang] = pickLangs(day, { many: false });
  await fetchInput(day);
  const mode: BuildMode = flags.heap && lang!.name === "rust" ? "heap" : "profile";
  console.log(c.bold(`Profiling day ${day} · ${lang!.name}${flags.heap ? " (heap)" : ""}`));
  console.log(c.dim(lang!.profileNotes));
  const cmd = await build(lang!, day, mode);
  if (!cmd) process.exit(1);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const outDir = path.join(paths.profiles, `${pad2(day)}-${lang!.name}-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });
  await lang!.profile(cmd, { day, input: paths.input(day), outDir, heap: !!flags.heap, saveOnly: !!flags.save });
}

function cmdStatus() {
  const { year, days } = config();
  const rows = [["day", "stars", ...LANGS.map((l) => l.name), "examples", "input"].map((h) => c.bold(h))];
  for (let d = 1; d <= days; d++) {
    const a = loadAnswers(d);
    const stars = (a["1"].correct ? "★" : "·") + (a["2"].correct ? "★" : "·");
    const examples = loadExamples(d);
    rows.push([
      String(d),
      c.yellow(stars),
      ...LANGS.map((l) => (fs.existsSync(l.source(d)) ? ok : c.dim("·"))),
      examples.length ? `${examples.length}${examples.some((e) => e.verify) ? c.yellow(" ⚠") : ""}` : c.dim("·"),
      fs.existsSync(paths.input(d)) ? ok : unlockTime(d).getTime() > Date.now() ? c.dim("locked") : c.dim("·"),
    ]);
  }
  console.log(c.bold(`Advent of Code ${year}`));
  console.log(table(rows));
}

async function cmdPuzzle() {
  const day = pickDay();
  // Re-render from the cached page; only download if there's no cache yet.
  const html = fs.existsSync(paths.puzzle(day)) ? fs.readFileSync(paths.puzzle(day), "utf8") : await fetchPuzzle(day);
  const md = writePuzzleMarkdown(day, html);
  if (flags.print) process.stdout.write(fs.readFileSync(md, "utf8"));
  else console.log(path.relative(ROOT, md));
}

function cmdOpen() {
  const day = pickDay();
  spawn("open", [puzzleUrl(day)], { stdio: "ignore", detached: true }).unref();
}

const commands: Record<string, () => unknown> = {
  new: cmdNew,
  fetch: cmdFetch,
  run: () => cmdRun(true),
  test: () => cmdRun(false),
  watch: cmdWatch,
  submit: cmdSubmit,
  bench: cmdBench,
  profile: cmdProfile,
  status: cmdStatus,
  open: cmdOpen,
  puzzle: cmdPuzzle,
  help: () => console.log(HELP),
};

if (flags.help) console.log(HELP);
else if (!commands[command]) die(`unknown command "${command}"; see: aoc help`);
else {
  try {
    await commands[command]!();
  } catch (e) {
    die(e instanceof Error ? e.message : String(e));
  }
}
