---
'@b-jones-rfd/func-help': patch
---

Docs for patterns that were only knowable from JSDoc or easy to get wrong; no API change.

- **`Reader#local`:** a README example that turns a handler needing a request id into one that runs with the base environment. `f`'s parameter must be annotated, or `R2` given as a type argument, to change the environment type; with neither, `f` takes the reader's own environment. Type tests now pin each form.
- **`getOrElse`:** the README and JSDoc for `Either` and `Except` say it takes a function of the failure, unlike Haskell's `fromRight`, which takes a value. For a constant default, write `() => value`.
- **Non-`Error` throws:** the README states what `Except.tryCatch`, `IO#attempt` and `AsyncIO#attempt` do with a thrown value that is not an `Error`: it becomes `new Error(String(value), { cause: value })`, with a fixed message when `String(value)` throws.
- **`AsyncIO#attempt`:** a README example that maps the `Except` before `run()`, so the whole pipeline is one chain and one `await`.
- **Promise values in `AsyncIO`:** the JSDoc for `AsyncIO.of`, `fromExcept` and `map`, and the README, say that a promise value is awaited though the type still says `AsyncIO<Promise<…>>`. Use `AsyncIO.from` for a promise, and `bind` for an async step.
