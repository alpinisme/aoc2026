// Runs a built solution and parses the protocol every language speaks:
//
//   argv:   <part: 1|2|all> [key=value ...]     (params, e.g. size=7)
//   stdin:  the puzzle input
//   stdout: lines "aoc\tparse\t<ns>" and "aoc\tpart<N>\t<ns>\t<answer>";
//           any other stdout line is your own debug output and is shown as-is.
//
// Peak memory comes from /usr/bin/time wrapped around the process.

import { spawn } from "node:child_process";
import fs from "node:fs";

export type Part = "1" | "2" | "all";

export interface PartResult {
  answer: string;
  ns: number;
}

export interface RunResult {
  parseNs?: number;
  parts: Partial<Record<"1" | "2", PartResult>>;
  /** Non-protocol stdout lines (your debug prints). */
  output: string[];
  stderr: string;
  code: number | null;
  signal: NodeJS.Signals | null;
  wallMs: number;
  peakRssBytes?: number;
  aborted: boolean;
}

export interface RunOptions {
  part: Part;
  params?: Record<string, string>;
  measureMemory?: boolean;
  signal?: AbortSignal;
  env?: Record<string, string>;
  /** Stream debug output live instead of only collecting it. */
  live?: boolean;
}

const TIME_BIN = "/usr/bin/time";
const canMeasure = fs.existsSync(TIME_BIN);

export function runSolution(cmd: string[], inputPath: string, opts: RunOptions): Promise<RunResult> {
  const args = [...cmd, opts.part, ...Object.entries(opts.params ?? {}).map(([k, v]) => `${k}=${v}`)];
  const measure = opts.measureMemory && canMeasure;
  const argv = measure ? [TIME_BIN, process.platform === "darwin" ? "-l" : "-v", ...args] : args;

  return new Promise((resolve) => {
    const started = performance.now();
    const stdin = fs.openSync(inputPath, "r");
    const child = spawn(argv[0]!, argv.slice(1), {
      stdio: [stdin, "pipe", "pipe"],
      env: { ...process.env, ...opts.env },
      signal: opts.signal,
    });
    fs.closeSync(stdin);
    const result: RunResult = { parts: {}, output: [], stderr: "", code: null, signal: null, wallMs: 0, aborted: false };
    let buf = "";
    const onLine = (line: string) => {
      const f = line.split("\t");
      if (f[0] === "aoc" && f[1] === "parse") result.parseNs = Number(f[2]);
      else if (f[0] === "aoc" && (f[1] === "part1" || f[1] === "part2")) {
        result.parts[f[1] === "part1" ? "1" : "2"] = { ns: Number(f[2]), answer: f.slice(3).join("\t").trim() };
      } else {
        result.output.push(line);
        if (opts.live) console.log(line);
      }
    };
    child.stdout!.setEncoding("utf8").on("data", (d: string) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        onLine(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.stderr!.setEncoding("utf8").on("data", (d: string) => (result.stderr += d));
    child.on("error", (err) => {
      if ((err as NodeJS.ErrnoException).name === "AbortError") result.aborted = true;
      else result.stderr += String(err);
    });
    child.on("close", (code, signal) => {
      if (buf) onLine(buf);
      result.code = code;
      result.signal = signal;
      result.wallMs = performance.now() - started;
      if (measure) {
        result.peakRssBytes = parsePeakRss(result.stderr);
        result.stderr = stripTimeOutput(result.stderr);
      }
      resolve(result);
    });
  });
}

function parsePeakRss(stderr: string): number | undefined {
  const mac = /(\d+)\s+maximum resident set size/.exec(stderr);
  if (mac) return Number(mac[1]);
  const linux = /Maximum resident set size \(kbytes\): (\d+)/.exec(stderr);
  if (linux) return Number(linux[1]) * 1024;
  return undefined;
}

function stripTimeOutput(stderr: string): string {
  // macOS: a "real/user/sys" line followed by indented counters. Linux -v: "\tCommand being timed: ..." block.
  const mac = stderr.search(/^\s+[\d.]+ real\s+[\d.]+ user/m);
  if (mac >= 0) return stderr.slice(0, mac);
  const linux = stderr.search(/^\tCommand being timed:/m);
  if (linux >= 0) return stderr.slice(0, linux);
  return stderr;
}

/** Collapse a failed run into a short reason. "todo" when the part isn't written yet. */
export function failureReason(r: RunResult): string {
  const s = r.stderr;
  if (/not yet implemented|\btodo\b/i.test(s)) return "todo";
  const lines = s.trim().split("\n").filter(Boolean);
  // Node, when something that isn't an Error is thrown: the thrown value is printed on the line after the "^" marker.
  const caret = lines.findIndex((l, i) => l.trim() === "^" && /triggerUncaughtException/.test(lines[i - 1] ?? ""));
  if (caret >= 0 && lines[caret + 1]) return `uncaught throw of a non-Error value: ${lines[caret + 1]!.trim().slice(0, 120)}`;
  const msg = lines.find((l) => /panicked|error|exception|crash/i.test(l)) ?? lines.at(-1) ?? "";
  return msg.trim().slice(0, 160) || (r.signal ? `killed by ${r.signal}` : `exit code ${r.code}`);
}

/**
 * Like runSolution, but when running both parts and part 1 dies (say it's
 * been broken while working on part 2), part 2 is retried on its own.
 */
export async function runParts(cmd: string[], inputPath: string, opts: RunOptions): Promise<RunResult> {
  const r = await runSolution(cmd, inputPath, opts);
  if (opts.part !== "all" || r.aborted || r.parts["1"] || r.parts["2"]) return r;
  const r2 = await runSolution(cmd, inputPath, { ...opts, part: "2" });
  return {
    ...r2,
    parts: { ...r.parts, ...r2.parts },
    output: [...r.output, ...r2.output],
    // Keep part 1's crash text visible when part 2 now works; otherwise r2's says why part 2 failed.
    stderr: r2.parts["2"] ? r.stderr + r2.stderr : r2.stderr,
    code: r2.parts["2"] ? r.code : r2.code,
    peakRssBytes: Math.max(r.peakRssBytes ?? 0, r2.peakRssBytes ?? 0) || undefined,
  };
}
