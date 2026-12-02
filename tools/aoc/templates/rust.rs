//! Day {{DAY}}
use aoc::Params;

type Input = Vec<String>;

fn parse(input: &str) -> Input {
    input.lines().map(str::to_owned).collect()
}

fn part1(_input: &Input, _p: &Params) -> u64 {
    todo!()
}

fn part2(_input: &Input, _p: &Params) -> u64 {
    todo!()
}

fn main() {
    aoc::run(parse, part1, part2);
}
