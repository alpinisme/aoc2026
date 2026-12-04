// Day 3
import type { Answer, Params } from "../lib/aoc.ts";

type Coordinate = readonly [number, number];
type Input = TreeSet;

class TreeSet {
  private readonly keys = new Set<number>();
  private readonly list: Coordinate[] = [];
  private readonly width: number;

  constructor(width: number) {
    this.width = width;
  }

  private inBounds(coord: Coordinate): boolean {
    return coord[0] >= 0 && coord[0] < this.width && coord[1] >= 0;
  }

  private encode(coord: Coordinate): number {
    return coord[1] * this.width + coord[0];
  }

  has(coord: Coordinate): boolean {
    return this.inBounds(coord) && this.keys.has(this.encode(coord));
  }

  add(coord: Coordinate) {
    if (!this.inBounds(coord)) throw new Error(`tree out of bounds: ${coord}`);
    this.keys.add(this.encode(coord));
    this.list.push(coord);
  }

  values(): readonly Coordinate[] {
    return this.list;
  }
}

export function parse(input: string): Input {
  let row = 0;
  let column = -1; // we start at -1 so that we can incremement on every char
  const trees: Input = new TreeSet(input.indexOf("\n"));

  for (const char of input) {
    column += 1;

    switch (char) {
      case ".": {
        continue;
      }
      case "\n": {
        row += 1;
        column = -1;
        continue;
      }

      case "#": {
        trees.add([column, row]);
        continue;
      }

      default: {
        throw new Error(
          `Unexpected character: ${char} at row ${row}, column ${column}`,
        );
      }
    }
  }
  return trees;
}

export function part1(input: Input, _p: Params): Answer {
  let leftCandidates: Coordinate[] = []; // per-row candidates
  let squares = 0;
  let row = 0;
  for (const tree of input.values()) {
    if (row !== tree[1]) {
      leftCandidates = [];
      row = tree[1];
    }

    for (const left of leftCandidates) {
      const distance = tree[0] - left[0];

      if (
        input.has([left[0], left[1] + distance]) &&
        input.has([tree[0], tree[1] + distance])
      ) {
        squares += 1;
      }
    }
    leftCandidates.push(tree);
  }

  return squares;
}

export function part2(input: Input, _p: Params): Answer {
  const trees = input.values();
  let squares = 0;
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    // every earlier tree is a candidate
    for (let j = 0; j < i; j++) {
      const left = trees[j];
      const rowDistance = tree[1] - left[1];
      const columnDistance = tree[0] - left[0];
      if (columnDistance <= 0) continue;

      if (
        input.has([left[0] - rowDistance, left[1] + columnDistance]) &&
        input.has([tree[0] - rowDistance, tree[1] + columnDistance])
      ) {
        squares += 1;
      }
    }
  }

  return squares;
}
