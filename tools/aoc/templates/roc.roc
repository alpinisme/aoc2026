app [main!] { pf: platform "https://github.com/roc-lang/basic-cli/releases/download/0.28.1/7brgwR8YUqfeGrkdfF1V4GPPN7DnP7ftqub9KcrTEZtr.tar.zst" }

import pf.Stdin
import pf.Stdout
import pf.Monotonic
import pf.OsStr
import Aoc

## Day {{DAY}}

Input : List(Str)

parse : Str -> Input
parse = |input| Aoc.lines(input)

part1 : Input, Dict(Str, Str) -> Str
part1 = |_input, _params| crash "todo"

part2 : Input, Dict(Str, Str) -> Str
part2 = |_input, _params| crash "todo"

# ---- harness glue: reads stdin, times each step, prints `aoc\t...` lines ----

main! = |args| {
    strs = args.map(|a| OsStr.to_str_try(a) ?? "")
    part = strs.first() ?? "all"
    params = Aoc.params(strs.drop_first(1))
    input = Str.from_utf8(Stdin.read_to_end!()?) ?? ""

    t0 = Monotonic.now!()
    parsed = parse(input)
    Stdout.line!("aoc\tparse\t${Monotonic.elapsed!(t0).to_nanos().to_str()}")?

    if part == "1" or part == "all" {
        t1 = Monotonic.now!()
        a = part1(parsed, params)
        Stdout.line!("aoc\tpart1\t${Monotonic.elapsed!(t1).to_nanos().to_str()}\t${a}")?
    }
    if part == "2" or part == "all" {
        t2 = Monotonic.now!()
        b = part2(parsed, params)
        Stdout.line!("aoc\tpart2\t${Monotonic.elapsed!(t2).to_nanos().to_str()}\t${b}")?
    }
    Ok({})
}
