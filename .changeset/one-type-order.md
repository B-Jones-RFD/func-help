---
'@b-jones-rfd/func-help': minor
---

Settle four names and signatures before 1.0: one type parameter order and one `match` shape, `isFailed` on `Except`, and no second name for `State#run`.

**Breaking changes**

- **`Either.right` and `Either.tryCatch` take the Left type first**, as `Either<L, R>` does. Swap the type arguments wherever you name them: `Either.right<number, string>(1)` is now `Either.right<string, number>(1)`, and `Either.tryCatch<number, Error>(effect, onError)` is now `Either.tryCatch<Error, number>(effect, onError)`. Check every such call yourself: one whose two types both accept the value still compiles in the old order, possibly with the wrong type. `Either.right` needs both types or neither. Calls that name no types, and `Either.tryCatch` without `onError`, are unchanged.
- **`match` has one shape on `Either` and `Except`:** `match<B, C = B>`, where `B` is what the first handler returns and `C` what the second does, and the result is `B | C`. If you named the handlers object's type on `Either#match`, name the result instead, as in `match<string>(…)`, or leave it out. On `Except#match`, handlers that return different types now give their union where one wider type was inferred before; annotate the result or name the type if you relied on that.
- **`Except#isError` is now `isFailed`.** Rename the call.
- **`State#toFunction` is removed.** Write `(s) => state.run(s)`.
