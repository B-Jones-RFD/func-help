---
'@b-jones-rfd/func-help': patch
---

Error helpers and conversions: work on the failure side, recover from failures, move between the types, and turn a throw back into data.

- **`Either`:** `mapLeft` (Haskell's `first`), `bimap`, `catchError` (recover from a `Left`; the `Right` type stays the same) and `tap` (a side effect on a `Right`).
- **`Except`:** `mapError` (Haskell's `withExcept`; `Error` to `Error`), `catchError`, `tap`, `Except.fromEither` (from an `Either` whose `Left` is an `Error`) and `toEither()`. `Except.tryCatch` now also captures a thrown value that can't be turned into a string (an object with no prototype, or one whose `toString` throws), where before it threw.
- **`IO`:** `attempt()` gives an `IO<Except<A>>`: a throw anywhere earlier in the chain becomes a failure, and `run()` never throws (Haskell's `try`).
- **`AsyncIO`:** `AsyncIO.fromIO` (lazy; the IO runs on each run), `AsyncIO.fromExcept` (a failure rejects with its `Error`) and `attempt()`, whose `run()` never rejects.
