---
'@b-jones-rfd/func-help': minor
---

An inline `failed` in an `IO` or `AsyncIO` list is typed `never` instead of `any`, and an `Either.do` or `Except.do` block can loop any number of times.

**Breaking changes**

- **`IO.sequence`, `AsyncIO.sequence` and `AsyncIO.concurrently` type an inline `failed` as `never`, not `any`.** In `IO.sequence([IO.of(1), IO.failed(error)])` the second value was `any`, so code using it was not checked. If that code no longer compiles, name the type: `IO.failed<string>(error)`. Three related cases change too:
  - **An inline `AsyncIO.from` whose promise has no type** was `any`. It is now `never` if the promise always rejects, and `unknown` for `new Promise(…)`. Write `new Promise<string>(…)`.
  - **A list typed `any`** now gives an array of `never`, as `Except.sequence` does. Give the list a type.
  - **A generic function of your own that passes a tuple on:** `items: T`, with `T extends readonly IO<any>[]`, may still compile but give an array of `any`, and `items: { [K in keyof T]: IO<T[K]> }` no longer compiles. Pass `items as unknown as readonly IO<unknown>[]` and cast the result, or take `readonly IO<A>[]` if you don't need a tuple.

**Other changes**

- **`Either.do` / `Except.do`:** run the block in a loop. Before, a `for` loop that yielded a few thousand times threw a `RangeError`. A yielded value of another kind, which only a cast can reach, now throws a `TypeError`.
- **`AsyncIO.mapConcurrently` / `AsyncIO.concurrently`:** an item of another kind, which only a cast can reach, now rejects `run()` with a `TypeError`, as in `traverse` and `sequence`. The other items still start.
- **`TypeError` message:** an item of another kind in any of the four `AsyncIO` statics now gives `AsyncIO: every item must be an AsyncIO`.
- **Docs for `do` blocks:** a yielded failure abandons the block, so a `catch` or `finally` around the `yield*` doesn't run; the docs now say so, and how to recover on the step itself.
- **Docs for `Do`:** it doesn't reliably catch a block that mixes kinds. It needs a monad whose `bind` calls its function at most once, so a list monad gives wrong results. Over a monad that runs at once, a long block can overflow the stack.
- **Docs for `AsyncIO#tap`:** a promise its function returns is not awaited, and its rejection goes unhandled. Use `bind` for an async effect.
