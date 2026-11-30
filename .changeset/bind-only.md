---
'@b-jones-rfd/func-help': minor
---

Keep one name for each operation, Haskell's: `bind` for `>>=` and `State.of` for `pure`.

- **`bind`** is now a method on the prototype of `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT`, rather than a property copied onto every instance. It no longer appears in `Object.keys` or in a spread of an instance.
- **`Monad<T>`** declares `map` and `bind`.

**Breaking changes**

- **`flatMap` is removed** from `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT` (deprecated in 0.5.2). Rename each call to `bind`, which behaves the same.
- **`State.return` is removed** (deprecated in 0.5.2). Use `State.of`.
- **`Monad<T>.flatMap` is renamed `bind`.** If you pass a monad of your own to `Do` or `StateT`, rename its `flatMap` method to `bind`.
