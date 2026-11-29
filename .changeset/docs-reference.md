---
'@b-jones-rfd/func-help': patch
---

Document every export, and rewrite the README.

- **README:** new sections for Requirements (Node 22.12, the TypeScript window, browsers), Quick start, Usage (one section per module) and API (one table per module). The description names Haskell as the prior art and links to tea-set.
- **API reference:** every class, static and method has a summary, parameter and return docs, an example, and a category, so the generated reference is grouped by module. Where a name differs from Haskell's, the docs say so.
- **`Do` and `StateT`:** the docs and examples show the cast to the concrete monad that callers need, because `Do`'s result and `StateT.run` are typed as the `Monad` interface.
