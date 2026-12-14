---
'@b-jones-rfd/func-help': patch
---

`AsyncIO` runs chains of any depth without overflowing the stack, so a long chain or a recursive loop (retrying, polling, paging) is limited by memory, not the call stack.

- **`AsyncIO#run`:** handles `map`, `bind`, `tap`, `attempt` and `AsyncIO.do` at any depth, including chains built in a loop. Before, about 9,000 steps overflowed, and the promise `run()` returned rejected with a `RangeError`.
- **`attempt` at depth:** captures a rejection from anywhere earlier in a deep chain. Before, a deep chain with `attempt` in it could capture the stack overflow itself and give a wrong value with no error.
- **Recursion through `traverse`, `sequence`, `mapConcurrently` and `concurrently`:** runs at any depth. `traverse` and `sequence` still start their first item before `run()` returns, however deep the recursion. A run nested more than 255 levels deep inside `mapConcurrently` or `concurrently` items starts a microtask later instead of at once, so the stack can't overflow.
- **A step or item of another kind:** if a `bind` step returns a monad of another kind, or a `traverse` or `sequence` item is one, which only an untyped `Do.run`/`Do.with` or a cast can do, the promise `run()` returns now rejects with a `TypeError`. Before, `run()` called the value's own `run()` and resolved to what it returned.

Laziness, re-runs, where a rejection surfaces, every signature, and when effects start and callbacks run are unchanged, apart from the nesting limit above and three cases the types don't allow or that are rare: a promise from another realm (an iframe or `vm`) returned by a `from` effect now settles two microtasks later, an effect that returns a plain value now resolves to it, and a synchronous thenable's callbacks now run after `run()` returns.
