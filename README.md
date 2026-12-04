# Advent of Code 2026

A harness for solving AoC in Rust, Haskell, TypeScript and Roc. It downloads inputs, pulls
examples off the puzzle page, runs them as tests, submits answers with guardrails, and
benchmarks and profiles solutions in each language.

## Setup

1. Get your session cookie: on adventofcode.com, open devtools → Application → Cookies, and copy `session`.
   Save it to `~/.config/aoc/session` (or `./.aoc-session`, which is gitignored, or `$AOC_SESSION`).
2. Put a repo URL or other contact in `"contact"` in `aoc.config.json`. AoC asks automated tools to
   identify themselves in the User-Agent.
3. Set `"defaultLangs"` to the languages `aoc new` should create files for.
4. Toolchains: `node` ≥ 24, `cargo`, `cabal` with GHC 9.12.4 (`ghcup install ghc 9.12.4`; pinned in `haskell/cabal.project`, so your default GHC is untouched), `roc` 0.1.0 (`brew install roc-lang/roc/roc`).
   Profiling uses `samply` and, optionally, `hyperfine` (`brew install samply hyperfine`). For
   Haskell graphs: `cabal install eventlog2html profiteur`.

`npm install` is only needed for editor types and `npm run typecheck`. The harness itself has no dependencies.

## Puzzle night

```sh
./aoc new --wait          # sleeps until midnight ET, then creates the files, downloads the input, extracts examples
./aoc watch               # on every save: build → examples → real input
./aoc submit              # runs part 1, refuses known-bad answers, asks y/n, submits; on success fetches part 2's examples
./aoc watch               # carry on with part 2
./aoc submit              # part 2 (chosen automatically once part 1 is solved)
```

The day defaults to the latest unlocked puzzle. The language defaults to the only solution that
exists for that day, or else the first entry in `defaultLangs`. You can put arguments in any
order: `./aoc run 5 hs`, `./aoc run hs 5`.

Every puzzle download also writes a Markdown copy of the puzzle to `data/puzzles/NN.md`, next to
the HTML. It includes the part 2 text once that's unlocked, any answers you've already given, and
the hover-text easter eggs as footnotes.

| command                                          | what it does                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `aoc new [day] [langs…] [--wait]`                | Create solution files from templates, download the input and puzzle, and extract examples     |
| `aoc watch [day] [lang] [-p N]`                  | Re-run on save. An edit cancels the run in progress, including runs stuck in an infinite loop |
| `aoc run [day] [lang\|all] [-p N]`               | Examples, then the real input, with timings and peak RSS                                      |
| `aoc run … -i FILE` / `aoc watch … -i FILE`      | Run FILE in place of the real input: skips the examples and isn't checked against your answers |
| `aoc test [day] [lang\|all]`                     | Examples only. Exits non-zero on failure                                                      |
| `aoc submit [day] [part] [lang] [-y]`            | Submit with guardrails (see below)                                                            |
| `aoc fetch [day] [--force]`                      | Re-download the puzzle and merge any new examples (`--force` re-downloads the input too)      |
| `aoc bench [day] [langs…] [-n 10] [--hyperfine]` | Median timings per phase across languages                                                     |
| `aoc profile [day] [lang] [--heap] [--save]`     | Profile with the language's own tools                                                         |
| `aoc status`                                     | Stars, solutions, examples and inputs per day                                                 |
| `aoc open [day]`                                 | Open the puzzle in a browser                                                                  |
| `aoc puzzle [day] [--print]`                     | Re-render the cached puzzle page as Markdown (`--print` writes it to the terminal)            |

## Writing a solution

Every language uses the same structure: `parse(input) → Input`, then `part1(input, params)` and
`part2(input, params)`. The harness times each step separately, so parse time is not counted in
the part times. A part that isn't written yet (`todo!()`, `error "todo"`, `throw new Error("todo")`,
`crash "todo"`) shows as `todo` rather than as an error.

| language   | day file                   | shared code                                                             |
| ---------- | -------------------------- | ----------------------------------------------------------------------- |
| Rust       | `rust/src/bin/dayNN.rs`    | `rust/src/lib.rs` (crate `aoc`)                                         |
| Haskell    | `haskell/src/DayNN.hs`     | `haskell/src/Aoc.hs` and other modules you add                          |
| TypeScript | `typescript/days/dayNN.ts` | `typescript/lib/aoc.ts`                                                 |
| Roc        | `roc/dayNN.roc`            | `roc/Aoc.roc` (pure helpers; the I/O code is at the bottom of each day) |

Debug output goes to stdout or stderr as usual (`dbg!`, `Debug.Trace`, `console.log`, `dbg`).
The harness shows it under the run, marked `│` for stdout and `┊` for stderr.

Haskell: `Days.hs` and the module list in `aoc.cabal` are regenerated from whichever `DayNN.hs`
files exist. The parsed input must be `NFData` so it can be fully evaluated before part 1's timer starts.
`parse` can take the raw input as `String`, `Text` or `ByteString`; its type signature decides,
and the conversion happens before the parse timer starts. For non-boot packages such as
`attoparsec`, add them to `build-depends` in the `common shared` stanza of `aoc.cabal` (the
harness only rewrites the day-module list).

### Params: when the example uses different numbers

Many puzzles use smaller settings for the example, such as a 7×7 grid instead of 71×71, or
10 steps instead of 1000. Read those settings as params with the real-input value as the default:

```rust
let size: usize = p.get("size", 71);          // Rust
```

```haskell
size = param "size" 71 ps                      -- Haskell
```

```ts
const size = p.num("size", 71); // TypeScript
```

```roc
size = Aoc.param_u64(params, "size", 71)       # Roc
```

Then set `"params": { "size": "7" }` on that example in `data/examples/NN.json`.

## Examples (the generated tests)

`data/examples/NN.json` lists the examples. Each example's input is in `data/examples/NN/<name>.txt`:

```json
{ "examples": [{ "name": "1", "part1": "142", "part2": "281", "params": {} }] }
```

- **Extraction** is plain code with no LLM. The example is the `<pre><code>` block introduced by
  "for example". The expected answer is the last `<code><em>` in each part. When the extractor
  is unsure (several code blocks, no highlighted answer), it adds a `"verify"` note. `aoc test`
  then shows a warning until you check the example against `data/puzzles/NN.md` and delete the note.
- **Example lists** ("Here are a few more examples:") become one example per item: the item's first
  inline `code` is the input, and its highlighted answer is the expected answer. Examples that only
  appear inside a sentence aren't picked up; add those by hand. On older pages that don't highlight
  answers (2015, early 2016), each item's last `code` is taken as the answer and the earlier ones as
  inputs, flagged with `"verify"`.
- **Part 2 examples** appear on the page only after you solve part 1. `aoc submit` re-fetches the
  page automatically when part 1 is accepted, or you can run `aoc fetch`.
- **Merging never overwrites your edits.** Once a part has examples, re-fetching only fills in
  missing expected answers. It doesn't add that part's examples again, so ones you deleted or
  rewrote stay that way.
- **Adding your own test cases**: drop in a `.txt` file and add an entry. Set `part1` or `part2`
  to `null` to skip that part for an example.
- One test runner, in the harness, covers all four languages. Unit tests inside a language
  (`#[test]`, `expect`, etc.) still work as normal with `cargo test`, `roc test` and so on.

## Answers and submission guardrails

`data/answers/NN.json` keeps the accepted answer, every rejected answer, and the tightest
too-low/too-high bounds. `aoc submit` will not submit:

- an empty answer
- an answer that was already rejected
- an answer outside the known bounds
- an answer to a part that is already solved

It also warns before submitting if the examples fail.

Once a part is accepted, every later `run`, `watch` and `bench` checks the real input against the
accepted answer. You can refactor or optimize knowing a regression will show up immediately.

## Performance

**`aoc bench`** runs each language several times and reports:

- the median of the in-process parse, part 1 and part 2 times
- the median wall time, which includes process startup (about 100ms for Node)
- peak RSS, taken from `/usr/bin/time`

`--hyperfine` hands the binaries to hyperfine instead, for wall-clock statistics.

**`aoc profile`** builds a profiling version and runs the real input:

| language   | CPU (default)                                                                                                                                                               | `--heap`                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Rust       | `samply` flame graph in Firefox Profiler. Built with the `profiling` cargo profile (release + debug info)                                                                   | `dhat` allocation profile. View it in dh_view |
| Haskell    | Profiling build in `dist-prof`, run with `+RTS -p -hy -l -s`. Writes a `.prof` cost-centre report, heap profile and eventlog. Uses `eventlog2html`/`profiteur` if installed | `-hT` heap profile by closure type            |
| TypeScript | `node --cpu-prof`. Open in Chrome DevTools or speedscope                                                                                                                    | `node --heap-prof`                            |
| Roc        | `samply` on an optimized `--debug` build                                                                                                                                    | (CPU only)                                    |

Output goes to `profiles/NN-lang-timestamp/`. Without `--save`, samply opens the profile in a viewer straight away.

## The protocol (for adding a language)

The harness runs a built solution as `<cmd> <part: 1|2|all> [key=value…]`, with the input on
stdin. It reads lines of the form `aoc\tparse\t<ns>` and `aoc\tpartN\t<ns>\t<answer>` from
stdout. Every other line is passed through as debug output. To add a language, add an entry in
`tools/aoc/langs.ts` (source path, scaffold, build, profile) and a template in `tools/aoc/templates/`.

## Repo hygiene

AoC asks people not to publish inputs or puzzle text, so `data/inputs/`, `data/puzzles/` and
`data/answers/` are gitignored. The extracted examples in `data/examples/` are not ignored, because
you'll edit them by hand. Add `data/examples/` to `.gitignore` if the repo will be public and
you'd rather not publish them either.
