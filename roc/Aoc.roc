## Shared pure helpers for Roc solutions. Import with `import Aoc`.
## (Effects such as reading stdin live in each day's app, at the bottom of the file.)
Aoc :: [].{

    ## Parse `key=value` command-line arguments into params.
    params : List(Str) -> Dict(Str, Str)
    params = |args|
        args.fold(
            Dict.empty(),
            |dict, arg| {
                kv = arg.split_on("=")
                match kv {
                    [k, v] => dict.insert(k, v)
                    _ => dict
                }
            },
        )

    ## A numeric param, e.g. `Aoc.param_u64(params, "size", 71)` where an example sets `size=7`.
    param_u64 : Dict(Str, Str), Str, U64 -> U64
    param_u64 = |ps, key, default|
        match ps.get(key) {
            Ok(v) => U64.from_str(v) ?? default
            Err(_) => default
        }

    ## Non-empty lines of the input.
    lines : Str -> List(Str)
    lines = |input| input.split_on("\n").keep_if(|l| !l.is_empty())
}

expect Aoc.lines("a\nb\n") == ["a", "b"]
expect Aoc.param_u64(Aoc.params(["size=7"]), "size", 71) == 7
