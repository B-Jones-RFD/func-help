---
'@b-jones-rfd/func-help': patch
---

`Either.sequence`, `Either.sequenceAll` and `Except.sequence` accept items built inline where the result's type is declared.

- **`Except.sequence`:** `const r: Except<[number, string]> = Except.sequence([Except.ok(1), Except.failed(error)])` now compiles, as does the same call in a function with a declared return type. Before, the inline `failed` was typed `unknown`, which didn't fit.
- **`Either.sequence` / `Either.sequenceAll`:** the same, for an inline `Either.left` or `Either.right`. Before, a list with no Left in it failed too.

A literal type still has to be named: where the Left is declared `'x' | 'y'`, write `Either.left<'x' | 'y'>('x')`.

Three rare forms no longer compile:

- **A type argument that names `unknown`,** such as `Except.sequence<unknown[]>(…)`. Leave it out, and the types are inferred. The same goes for the two `Either` functions.
- **`Parameters<typeof Except.sequence>[0]` as the type of a list.** Write `readonly Except<A>[]`. The same goes for the two `Either` functions.
- **An inline object with a method that uses `this`,** in `Except.sequence` or `Either.sequence`, where the result's type is declared. On TypeScript 5.8, any method or `function` expression does it. Name the type: `Except.ok<User>({ … })`.

Only the types change; nothing is different at run time.
