// Language plug-ins: where a day's solution lives, how to scaffold it, build it,
// and profile it. Adding a language means adding one entry here plus a template.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, pad2 } from "./config.ts";
import { c } from "./ui.ts";

export type BuildMode = "release" | "profile" | "heap";

export interface ProfileContext {
  day: number;
  input: string;
  outDir: string;
  heap: boolean;
  /** Save the profile without opening a viewer. */
  saveOnly: boolean;
}

export interface Lang {
  name: string;
  aliases: string[];
  source(day: number): string;
  /** Directories whose changes should trigger a rebuild in `aoc watch`. */
  watch: string[];
  scaffold(day: number): void;
  /** Build if needed; returns the argv that runs the solution. */
  build(day: number, mode?: BuildMode): Promise<string[]>;
  profile(cmd: string[], ctx: ProfileContext): Promise<void>;
  profileNotes: string;
}

export class BuildError extends Error {}

// ---------------------------------------------------------------------------
// helpers

function tool(name: string): boolean {
  return spawnSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" }).status === 0;
}

/** Run a build step; output is only shown when it fails (warnings with --verbose). */
export async function exec(argv: string[], cwd: string, env?: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0]!, argv.slice(1), { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (e) => reject(new BuildError(`${argv[0]}: ${e.message}`)));
    child.on("close", (code) => {
      if (code === 0) {
        if (process.env.AOC_VERBOSE && out.trim()) console.error(out);
        resolve(out);
      } else reject(new BuildError(out.trim() || `${argv.join(" ")} exited with ${code}`));
    });
  });
}

/** Run a command attached to the terminal, with the puzzle input on stdin. */
function interactive(argv: string[], input: string, cwd = ROOT, env?: Record<string, string>): Promise<number | null> {
  return new Promise((resolve) => {
    const stdin = fs.openSync(input, "r");
    const child = spawn(argv[0]!, argv.slice(1), { cwd, stdio: [stdin, "inherit", "inherit"], env: { ...process.env, ...env } });
    fs.closeSync(stdin);
    child.on("close", resolve);
    child.on("error", (e) => {
      console.error(c.red(`${argv[0]}: ${e.message}`));
      resolve(1);
    });
  });
}

function template(name: string, day: number): string {
  return fs
    .readFileSync(path.join(import.meta.dirname, "templates", name), "utf8")
    .replaceAll("{{DAY}}", String(day))
    .replaceAll("{{DAY2}}", pad2(day));
}

function writeNew(file: string, contents: string): boolean {
  if (fs.existsSync(file)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
  console.log(`  created ${path.relative(ROOT, file)}`);
  return true;
}

/** samply: sampling CPU profiler for native binaries; opens Firefox Profiler. */
async function samply(cmd: string[], ctx: ProfileContext) {
  if (!tool("samply")) {
    console.log(c.yellow("samply not found: brew install samply (or cargo install samply)"));
    return;
  }
  const out = path.join(ctx.outDir, "samply.json.gz");
  const args = ["samply", "record", "--save-only", "-o", out, "--", ...cmd, "all"];
  await interactive(args, ctx.input);
  console.log(`\nCPU profile: ${c.cyan(path.relative(ROOT, out))}`);
  if (ctx.saveOnly) console.log(`view with: samply load ${path.relative(ROOT, out)}`);
  else await interactive(["samply", "load", out], ctx.input);
}

// ---------------------------------------------------------------------------
// Rust: one cargo package; each day is a binary in src/bin linking the shared lib.

const RUST = path.join(ROOT, "rust");
const rust: Lang = {
  name: "rust",
  aliases: ["rs"],
  source: (day) => path.join(RUST, "src/bin", `day${pad2(day)}.rs`),
  watch: [path.join(RUST, "src")],
  scaffold(day) {
    writeNew(this.source(day), template("rust.rs", day));
  },
  async build(day, mode = "release") {
    const bin = `day${pad2(day)}`;
    const profile = mode === "release" ? "release" : "profiling";
    const args = ["cargo", "build", "--color=always", "-q", "--profile", profile, "--bin", bin];
    if (mode === "heap") args.push("--features", "dhat-heap");
    await exec(args, RUST);
    return [path.join(RUST, "target", profile, bin)];
  },
  async profile(cmd, ctx) {
    if (ctx.heap) {
      // dhat writes dhat-heap.json into the working directory.
      await interactive([...cmd, "all"], ctx.input, ctx.outDir);
      console.log(`\nHeap profile: ${c.cyan(path.relative(ROOT, path.join(ctx.outDir, "dhat-heap.json")))}`);
      console.log("view it at https://nnethercote.github.io/dh_view/dh_view.html (load the file; it stays local)");
    } else await samply(cmd, ctx);
  },
  profileNotes: "CPU: samply flame graph (profiling = release + debug symbols). --heap: dhat allocation profile.",
};

// ---------------------------------------------------------------------------
// Haskell: one cabal package; Days.hs and the cabal module list are generated
// from the DayNN.hs files present, and a single executable dispatches on the day.

const HS = path.join(ROOT, "haskell");
const hsDays = () =>
  fs.existsSync(path.join(HS, "src"))
    ? fs.readdirSync(path.join(HS, "src")).flatMap((f) => (/^Day(\d\d)\.hs$/.exec(f) ? [Number(f.slice(3, 5))] : [])).sort((a, b) => a - b)
    : [];

function regenerateHaskellRegistry() {
  const days = hsDays();
  const mods = days.map((d) => `Day${pad2(d)}`);
  const daysHs = [
    "-- Generated by the aoc harness from the DayNN.hs files present. Do not edit.",
    "module Days (days) where",
    "",
    "import Aoc (Solution)",
    ...mods.map((m) => `import qualified ${m}`),
    "",
    "days :: [(Int, Solution)]",
    `days = [${days.map((d) => `(${d}, Day${pad2(d)}.solution)`).join(", ")}]`,
    "",
  ].join("\n");
  const daysFile = path.join(HS, "src/Days.hs");
  if (!fs.existsSync(daysFile) || fs.readFileSync(daysFile, "utf8") !== daysHs) fs.writeFileSync(daysFile, daysHs);

  const cabalFile = path.join(HS, "aoc.cabal");
  const cabal = fs.readFileSync(cabalFile, "utf8");
  const updated = cabal.replace(/(-- BEGIN DAYS\n)[\s\S]*?([ \t]*-- END DAYS)/, (_, a: string, b: string) => a + mods.map((m) => `    ${m}\n`).join("") + b);
  if (updated !== cabal) fs.writeFileSync(cabalFile, updated);
}

const hsBinCache = new Map<string, string>();
const haskell: Lang = {
  name: "haskell",
  aliases: ["hs"],
  source: (day) => path.join(HS, "src", `Day${pad2(day)}.hs`),
  watch: [path.join(HS, "src"), path.join(HS, "app")],
  scaffold(day) {
    writeNew(this.source(day), template("haskell.hs", day));
    regenerateHaskellRegistry();
  },
  async build(day, mode = "release") {
    regenerateHaskellRegistry();
    const flags =
      mode === "release"
        ? []
        : ["--enable-profiling", "--profiling-detail=toplevel-functions", "--builddir=dist-prof"];
    await exec(["cabal", "build", "-v0", ...flags, "exe:aoc-hs"], HS);
    const key = flags.join(" ");
    if (!hsBinCache.has(key)) hsBinCache.set(key, (await exec(["cabal", "list-bin", "-v0", ...flags, "exe:aoc-hs"], HS)).trim());
    return [hsBinCache.get(key)!, String(day)];
  },
  async profile(cmd, ctx) {
    // -p: cost-centre profile (.prof); -hy: heap by type; -l: eventlog (for eventlog2html); -s: GC/alloc summary.
    const rts = ["+RTS", "-p", ctx.heap ? "-hT" : "-hy", "-l", "-s", "-RTS"];
    await interactive([...cmd, "all", ...rts], ctx.input, ctx.outDir);
    const files = fs.readdirSync(ctx.outDir);
    console.log(`\nprofile files in ${c.cyan(path.relative(ROOT, ctx.outDir))}: ${files.join(", ")}`);
    const prof = files.find((f) => f.endsWith(".prof"));
    const eventlog = files.find((f) => f.endsWith(".eventlog"));
    if (prof) {
      const top = fs.readFileSync(path.join(ctx.outDir, prof), "utf8").split("\n").slice(0, 30).join("\n");
      console.log(c.dim(top));
    }
    if (eventlog && tool("eventlog2html")) {
      await exec(["eventlog2html", eventlog], ctx.outDir);
      const html = path.join(ctx.outDir, `${eventlog}.html`);
      console.log(`heap graph: ${c.cyan(path.relative(ROOT, html))}`);
      if (!ctx.saveOnly) spawn("open", [html], { stdio: "ignore", detached: true }).unref();
    } else if (eventlog) console.log(c.yellow("for heap graphs: cabal install eventlog2html"));
    if (prof && tool("profiteur")) {
      await exec(["profiteur", prof], ctx.outDir);
      console.log(`cost-centre explorer: ${c.cyan(path.relative(ROOT, path.join(ctx.outDir, prof.replace(/\.prof$/, ".prof.html"))))}`);
    } else if (prof) console.log(c.yellow("for an interactive cost-centre view: cabal install profiteur"));
  },
  profileNotes: "Profiling build (dist-prof) run with +RTS -p -hy -l -s. --heap uses -hT. Views via eventlog2html / profiteur if installed.",
};

// ---------------------------------------------------------------------------
// TypeScript: run directly by Node (type stripping, no build step).

const TS = path.join(ROOT, "typescript");
const typescript: Lang = {
  name: "typescript",
  aliases: ["ts"],
  source: (day) => path.join(TS, "days", `day${pad2(day)}.ts`),
  watch: [path.join(TS, "days"), path.join(TS, "lib")],
  scaffold(day) {
    writeNew(this.source(day), template("typescript.ts", day));
  },
  async build(day) {
    return [process.execPath, path.join(TS, "lib/run.ts"), String(day)];
  },
  async profile(cmd, ctx) {
    const [node, ...rest] = cmd;
    const flags = ctx.heap
      ? ["--heap-prof", `--heap-prof-dir=${ctx.outDir}`]
      : ["--cpu-prof", `--cpu-prof-dir=${ctx.outDir}`, "--cpu-prof-interval=100"];
    await interactive([node!, ...flags, ...rest, "all"], ctx.input);
    const files = fs.readdirSync(ctx.outDir);
    for (const f of files) console.log(`profile: ${c.cyan(path.relative(ROOT, path.join(ctx.outDir, f)))}`);
    console.log("open in Chrome DevTools (Performance / Memory tab → Load) or drag into https://www.speedscope.app");
  },
  profileNotes: "node --cpu-prof (or --heap-prof with --heap). Opens in Chrome DevTools or speedscope.",
};

// ---------------------------------------------------------------------------
// Roc: each day is a standalone app; shared pure helpers live in roc/Aoc.roc.

const ROC = path.join(ROOT, "roc");
const roc: Lang = {
  name: "roc",
  aliases: [],
  source: (day) => path.join(ROC, `day${pad2(day)}.roc`),
  watch: [ROC],
  scaffold(day) {
    writeNew(this.source(day), template("roc.roc", day));
  },
  async build(day, mode = "release") {
    const out = path.join(ROC, "build", mode === "release" ? "" : "debug", `day${pad2(day)}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    // roc has no build cache of its own across runs: skip the build if the binary is newer than every .roc file.
    const newest = Math.max(...fs.readdirSync(ROC).filter((f) => f.endsWith(".roc")).map((f) => fs.statSync(path.join(ROC, f)).mtimeMs));
    if (fs.existsSync(out) && fs.statSync(out).mtimeMs > newest) return [out];
    const args = ["roc", "build", "--opt=speed", `--output=${out}`, this.source(day)];
    if (mode !== "release") args.push("--debug");
    const log = await exec(args, ROC);
    // roc can report errors yet still emit a binary that crashes at the bad spot; treat any error as a failure.
    const errs = /(\d+) errors? and \d+ warnings? found/.exec(log);
    if (errs && Number(errs[1]) > 0) throw new BuildError(log.trim());
    return [out];
  },
  async profile(cmd, ctx) {
    if (ctx.heap) console.log(c.yellow("no heap profiler wired up for Roc; peak RSS is shown by `aoc run`. Profiling CPU instead."));
    await samply(cmd, ctx);
  },
  profileNotes: "Optimized build with --debug symbols, sampled with samply.",
};

export const LANGS: Lang[] = [rust, haskell, typescript, roc];

export function findLang(name: string): Lang | undefined {
  const n = name.toLowerCase();
  return LANGS.find((l) => l.name === n || l.aliases.includes(n));
}

export function langsWithDay(day: number): Lang[] {
  return LANGS.filter((l) => fs.existsSync(l.source(day)));
}
