// Day 3
import type { Answer, Params } from "../lib/aoc.ts";

type Input = string;

export function parse(input: string): Input {
  return input;
}

export function part1(input: Input, p: Params): Answer {
  let upperLeftCandidates: number[] = []; // per-row candidates, index from left
  let row = 0;
  let column = -1; // we start at -1 so that we can incremement on every char
  let squares = 0;
  // as an optimization, to avoid splitting the input, we just search for the end of the first line
  // we must do this ahead of time, so that we know the line length even on the first entry
  const lineLength = input.indexOf("\n") + 1;

  for (const char of input) {
    column += 1;

    switch (char) {
      case ".": {
        continue;
      }
      case "\n": {
        upperLeftCandidates = [];
        row += 1;
        column = -1;
        continue;
      }

      case "#": {
        for (const left of upperLeftCandidates) {
          const distance = column - left;
          const lowerLeftIndex = (row + distance) * lineLength + left;
          const lowerRightIndex = lowerLeftIndex + distance;
          if (input[lowerLeftIndex] === "#" && input[lowerRightIndex] === "#") {
            squares += 1;
          }
        }
        upperLeftCandidates.push(column);
        continue;
      }

      default: {
        throw new Error(
          `Unexpected character: ${char} at row ${row}, column ${column}`,
        );
      }
    }
  }
  return squares;
}

export function part2(input: Input, p: Params): Answer {
  let candidates: [number, number][] = []; // per-row candidates, index from left
  let row = 0;
  let column = -1; // we start at -1 so that we can incremement on every char
  let squares = 0;
  // as an optimization, to avoid splitting the input, we just search for the end of the first line
  // we must do this ahead of time, so that we know the line length even on the first entry
  const lineLength = input.indexOf("\n") + 1;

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
        for (const [candidateColumn, candidateRow] of candidates) {
          const rowDistance = row - candidateRow; // must be positive, since we're iterating down vertically
          const columnDistance = column - candidateColumn;

          if (columnDistance <= 0) continue;

          const nextPoint = [
            candidateColumn - rowDistance,
            candidateRow + columnDistance,
          ] as const;
          const finalPoint = [
            column - rowDistance,
            row + columnDistance,
          ] as const;

          if (finalPoint[0] < 0 || nextPoint[0] < 0) continue;

          const indexOf = (point: readonly [number, number]) =>
            point[1] * lineLength + point[0];

          if (
            input[indexOf(nextPoint)] === "#" &&
            input[indexOf(finalPoint)] === "#"
          ) {
            squares += 1;
          }
        }
        candidates.push([column, row]);
        continue;
      }

      default: {
        throw new Error(
          `Unexpected character: ${char} at row ${row}, column ${column}`,
        );
      }
    }
  }
  return squares;
}
