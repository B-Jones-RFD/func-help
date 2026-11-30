---
'@b-jones-rfd/func-help': patch
---

`sequence` and `traverse` for every type, and concurrent `AsyncIO`: combine many values into one, with tuples typed per position.

- **`Either`:** `Either.traverse(items, f)` and `Either.sequence(items)`. The first Left stops it; `sequence`'s Left is the union of the items' Lefts, and a tuple gives a tuple.
- **`Except`:** `Except.traverse` and `Except.sequence`. The first failure stops it; a tuple gives a tuple.
- **`IO`:** `IO.traverse` and `IO.sequence`, lazy: the items run in order on each `run()`.
- **`AsyncIO`:** `AsyncIO.traverse` and `AsyncIO.sequence` run the items one after another; `AsyncIO.mapConcurrently` and `AsyncIO.concurrently` run them at the same time, keep input order, reject with the first rejection, and leave no unhandled rejection.
