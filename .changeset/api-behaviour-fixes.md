---
'@b-jones-rfd/func-help': minor
---

Fix bugs in `AsyncIO`, `Do`, `State` and `Except`, and tighten the types of `Either.tryCatch` and `Except.match`.

- **`AsyncIO.tap`:** a rejected effect no longer causes an unhandled rejection. If the side effect throws, the promise returned by `run()` rejects with that error.
- **`AsyncIO.run`:** never throws synchronously. An effect that throws before returning a promise now rejects the promise `run()` returns.
- **`Do`:** a do-block over a lazy monad (`IO`, `AsyncIO`, `State`) runs none of its code until it is run, and gives the same result every time it is run. Before, the code up to the first `yield` ran when the block was built, and a second run returned `undefined`.
- **`State.of`:** works when passed as a function, for example `Do.with(State.of)`.
- **`Except`:** success and failure now follow the constructor used, not `instanceof Error`. `Except.ok(error)` is a success. An error from another realm (an iframe) passed to `failed` is a failure. `tryCatch` without `onError` wraps a thrown non-Error in an `Error`, keeping the thrown value as `cause`.
- **Docs:** each method that runs your function now says where an error it throws surfaces.

**Breaking changes**

- **`Either.tryCatch`:** without `onError`, the Left is typed `unknown`. A call that names the error type without converting it, such as `Either.tryCatch<number, MyError>(fn)`, no longer compiles. Pass `onError` to convert the thrown value instead.
- **`Except.match`:** it now takes a handlers object. Change `except.match(onError, onOk)` to `except.match({ failed: onError, ok: onOk })`, or use `except.fold(onError, onOk)`.
