---
'@b-jones-rfd/func-help': patch
---

`Either.sequenceAll` collects every failure from an array or tuple of Eithers, for independent checks such as the fields of a form.

- **`Either.sequenceAll`:** like `Either.sequence`, but returns every Left, in input order, as an array instead of stopping at the first; when every item is Right it gives the same result as `sequence`. A tuple stays a tuple with no `as const`. Haskell's `sequenceA` over `Validation`.
