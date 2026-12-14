---
'@b-jones-rfd/func-help': patch
---

Small helpers for glue that callers wrote by hand: lift an `Except` into `IO`, build a failing effect, flatten a nested value, and replace a success value.

- **`IO.fromExcept`:** lifts an `Except` into `IO`. `run()` gives the ok value, or throws the failure's `Error` itself; it is the inverse of `attempt`, and the synchronous twin of `AsyncIO.fromExcept`.
- **`IO.failed` / `AsyncIO.failed`:** an effect whose `run()` throws, or rejects with, the given `Error` itself. Nothing happens until `run()`, and `A` defaults to `never`, so the result fits any `IO<A>` or `AsyncIO<A>`. Haskell's `throwIO`, named to match `Except.failed`.
- **`join`:** a static on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `Reader` that flattens a nested value, the same as `m.bind((inner) => inner)`. `Either.join` keeps one Left type. Haskell's `join`.
- **`as` / `asUnit`:** instance methods on the same six types that replace the success value with a given value, or with `Unit`, leaving failures, effects, state and environment as they are. `as<B>` takes an explicit type argument to widen, as in `as<Change | undefined>(change)`. Haskell's `<$` and `void`.
