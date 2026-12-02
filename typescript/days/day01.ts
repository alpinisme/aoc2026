// Day 1
import type { Answer, Params } from "../lib/aoc.ts";

type Input = number[];

export function parse(input: string): Input {
  return input.trimEnd().split("\n").map(Number);
}

function sortByFrequency(input: Input): Input {
  const result: Map<number, number> = new Map();
  for (const item of input) {
    const soFar = result.get(item) ?? 0;
    result.set(item, soFar + 1);
  }
  return [...result].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}

export function part1(input: Input, p: Params): Answer {
  return sortByFrequency(input)
    .slice(-3)
    .reduce((a, b) => a * b);
}

export function part2(input: Input, p: Params): Answer {
  return sortByFrequency(input)
    .slice(0, 3)
    .reduce((a, b) => a * b);
}
