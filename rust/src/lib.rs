//! Shared runner for the Advent of Code harness. Each `src/bin/dayNN.rs` calls
//! [`run`] with its `parse`, `part1` and `part2` functions; the harness talks to
//! the binary over stdin/stdout (see tools/aoc/runner.ts).
//!
//! Put helpers shared across days (grids, parsing utilities, ...) in this crate.

use std::collections::HashMap;
use std::fmt::Display;
use std::io::{Read, Write};
use std::str::FromStr;
use std::time::{Duration, Instant};

#[cfg(feature = "dhat-heap")]
#[global_allocator]
static ALLOC: dhat::Alloc = dhat::Alloc;

/// Per-run settings that differ between the examples and the real input,
/// e.g. `p.get("size", 71)` where an example sets `size=7`.
#[derive(Debug, Default, Clone)]
pub struct Params(HashMap<String, String>);

impl Params {
    /// The parameter `key` parsed as `T`, or `default` when it isn't set.
    pub fn get<T: FromStr>(&self, key: &str, default: T) -> T {
        match self.0.get(key) {
            Some(v) => v.parse().unwrap_or_else(|_| panic!("param {key}={v} doesn't parse")),
            None => default,
        }
    }

    pub fn has(&self, key: &str) -> bool {
        self.0.contains_key(key)
    }
}

fn report(name: &str, elapsed: Duration, answer: Option<String>) {
    let mut out = std::io::stdout().lock();
    match answer {
        Some(a) => writeln!(out, "aoc\t{name}\t{}\t{}", elapsed.as_nanos(), a.replace('\n', "\\n")),
        None => writeln!(out, "aoc\t{name}\t{}", elapsed.as_nanos()),
    }
    .and_then(|_| out.flush())
    .expect("writing to stdout");
}

/// Read the input from stdin, then time and report parse, part 1 and part 2.
pub fn run<I, A: Display, B: Display>(
    parse: impl Fn(&str) -> I,
    part1: impl Fn(&I, &Params) -> A,
    part2: impl Fn(&I, &Params) -> B,
) {
    #[cfg(feature = "dhat-heap")]
    let _profiler = dhat::Profiler::new_heap();

    let mut args = std::env::args().skip(1);
    let part = args.next().unwrap_or_else(|| "all".into());
    let params = Params(
        args.filter_map(|a| a.split_once('=').map(|(k, v)| (k.to_owned(), v.to_owned())))
            .collect(),
    );
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).expect("reading stdin");

    let t = Instant::now();
    let parsed = parse(&input);
    report("parse", t.elapsed(), None);

    if part == "1" || part == "all" {
        let t = Instant::now();
        let a = part1(&parsed, &params);
        let elapsed = t.elapsed();
        report("part1", elapsed, Some(a.to_string()));
    }
    if part == "2" || part == "all" {
        let t = Instant::now();
        let b = part2(&parsed, &params);
        let elapsed = t.elapsed();
        report("part2", elapsed, Some(b.to_string()));
    }
}
