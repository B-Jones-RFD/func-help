---
'@b-jones-rfd/func-help': patch
---

`IO`, `State` and `Reader` run chains of any depth without overflowing the stack, so a long chain or a recursive loop (retrying, polling, paging) is limited by memory, not the call stack.

- **`IO`:** `run` handles `map`, `bind`, `tap`, `attempt`, `IO.traverse`, `IO.sequence` and `IO.do` at any depth, including a recursive `bind` loop and recursion through `traverse`. `attempt` captures a throw from anywhere earlier in a deep chain, wrapped as before.
- **`State`:** `run`, `eval`, `exec` and the function `toFunction` returns handle `map`, `bind`, `get`, `put`, `modify`, `gets` and `State.do` at any depth.
- **`Reader`:** `run` handles `map`, `bind`, `ask`, `asks`, `local` and `Reader.do` at any depth, putting back the environment when each `local` scope ends.
- **`bind` with a monad of another kind:** if a `bind` step returns a monad of another kind, which only an untyped `Do.run`/`Do.with` or a cast can do, `run` now throws a `TypeError` naming the expected type. Before, it ran wrongly without an error or failed with an unclear one.

Laziness, re-runs, where a throw surfaces and every signature are unchanged. `Either` and `Except` are eager, so a recursive loop through their `bind` is still plain JavaScript recursion.
