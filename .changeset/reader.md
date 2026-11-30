---
'@b-jones-rfd/func-help': patch
---

Add `Reader`: a computation that reads an environment (configuration or services) supplied once, at `run(env)`.

- **`Reader`:** `Reader.of`, `Reader.ask`, `Reader.asks`, `local`, `map`, `bind`, `run` and `Reader.do`, with `[Symbol.iterator]` for `yield*`. `Reader` is contravariant in its environment (`Reader<in R, out A>`), so a reader over part of an environment fits where the whole is supplied, and `Reader.do` infers the most specific environment the block yields. `local` may also take a different outer environment, as Haskell's `withReader` does.
