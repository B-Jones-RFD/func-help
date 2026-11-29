# @b-jones-rfd/func-help

## 0.5.0

### Minor Changes

- b5c69e9: Fix bugs in `AsyncIO`, `Do`, `State` and `Except`, and tighten the types of `Either.tryCatch` and `Except.match`.

  - **`AsyncIO.tap`:** a rejected effect no longer causes an unhandled rejection. If the side effect throws, the promise returned by `run()` rejects with that error.
  - **`AsyncIO.run`:** never throws synchronously. An effect that throws before returning a promise now rejects the promise `run()` returns.
  - **`Do`:** a do-block over a lazy monad (`IO`, `AsyncIO`, `State`) runs none of its code until it is run, and gives the same result every time it is run. Before, the code up to the first `yield` ran when the block was built, and a second run returned `undefined`.
  - **`State.of`:** works when passed as a function, for example `Do.with(State.of)`.
  - **`Except`:** success and failure now follow the constructor used, not `instanceof Error`. `Except.ok(error)` is a success. An error from another realm (an iframe) passed to `failed` is a failure. `tryCatch` without `onError` wraps a thrown non-Error in an `Error`, keeping the thrown value as `cause`.
  - **Docs:** each method that runs your function now says where an error it throws surfaces.

  **Breaking changes**

  - **`Either.tryCatch`:** without `onError`, the Left is typed `unknown`. A call that names the error type without converting it, such as `Either.tryCatch<number, MyError>(fn)`, no longer compiles. Pass `onError` to convert the thrown value instead.
  - **`Except.match`:** it now takes a handlers object. Change `except.match(onError, onOk)` to `except.match({ failed: onError, ok: onOk })`, or use `except.fold(onError, onOk)`.

## 0.4.0

### Minor Changes

- 9cd9911: Publish as an ES module only, and require Node 22.12 or later.

  - **ESM only:** the CommonJS build and the `module` field are gone. The package is `"type": "module"` with an `exports` map. On Node 22.12 and later, CommonJS code can still `require()` it.
  - **Node 22.12 or later:** `engines.node` is now `>=22.12.0`. CI tests 22.12.0 and the latest 22, 24 and 26.
  - **Browsers:** the test suite now also runs in Chromium and WebKit, and browsers with Baseline Widely available features are supported.
  - **Types:** the published declarations are checked against the oldest TypeScript in the two-year support window (5.8 today).
  - **Provenance:** releases are published from GitHub Actions with npm provenance.

## 0.3.1

### Patch Changes

- ab1e7ce: Update deployment config

## 0.3.0

### Minor Changes

- f0ecf47: Added AsyncIO monad

## 0.2.1

### Patch Changes

- 7e2c0cd: Add AsyncIO monad

## 0.2.0

### Minor Changes

- c536156: Added Except monad

## 0.1.1

### Patch Changes

- 0644223: Fix test error

## 0.1.0

### Minor Changes

- c3e8bf7: Initial implementation

## 0.0.1

### Patch Changes

- ca43bdf: Publish to NPM
