---
'@b-jones-rfd/func-help': patch
---

Deprecate `flatMap` and `State.return` in favour of their Haskell names. Both are removed in 0.6.0.

- **`flatMap`** on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT` is deprecated. Use `bind`, which is the same method (Haskell's `>>=`).
- **`State.return`** is deprecated. Use `State.of` (Haskell's `pure`).
- **`Monad<T>`:** in 0.6.0 the interface's `flatMap` member is renamed `bind`. If you pass your own monad to `Do` or `StateT`, give it a `bind` method then.
