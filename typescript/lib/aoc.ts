// Shared helpers for TypeScript solutions. Put utilities shared across days here.

/** Settings that differ between the examples and the real input, e.g. `p.num("size", 71)`. */
export class Params {
  readonly values: Map<string, string>;
  constructor(values: Map<string, string>) {
    this.values = values;
  }
  num(key: string, fallback: number): number {
    const v = this.values.get(key);
    return v === undefined ? fallback : Number(v);
  }
  str(key: string, fallback: string): string {
    return this.values.get(key) ?? fallback;
  }
  has(key: string): boolean {
    return this.values.has(key);
  }
}

export type Answer = number | bigint | string;

export interface Solution<I> {
  parse(input: string): I;
  part1(input: I, p: Params): Answer;
  part2(input: I, p: Params): Answer;
}
