---
'@b-jones-rfd/func-help': patch
---

Typed do notation: bound values get their real types and each block returns the concrete monad, with no casts.

- **`Either.do`:** a `do` block over `Either`. `const x = yield* m` binds the Right value; the first Left stops the block. The Left type is the union of the Left types the block yields.
- **`Except.do`:** a `do` block over `Except`; the first failure stops the block.
- **`IO.do`:** a `do` block as an `IO`. Nothing runs until `run()`, and each run starts the block afresh.
- **`AsyncIO.do`:** a `do` block as an `AsyncIO`, written as a plain generator function; each `yield*` waits for its step.
- **`State.do`:** a `do` block as a `State`, with the state type inferred from the States it yields.
- **`StateT.do`:** a `do` block as a `StateT`; takes the wrapped monad's `of`, like every `StateT` constructor.
- **`[Symbol.iterator]`** on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT`: what lets `yield*` bind them. Spreading one gives a one-element array holding the instance.
- **`Do.run` / `Do.with`:** for a monad of your own. `yield*` on a monad with the same `[Symbol.iterator]` gives a typed binding, and existing plain `yield` blocks work as before.
