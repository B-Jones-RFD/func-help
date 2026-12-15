# @b-jones-rfd/func-help

## 1.0.1

### Patch Changes

- 821cb5e: `Either.sequence`, `Either.sequenceAll` and `Except.sequence` accept items built inline where the result's type is declared.

  - **`Except.sequence`:** `const r: Except<[number, string]> = Except.sequence([Except.ok(1), Except.failed(error)])` now compiles, as does the same call in a function with a declared return type. Before, the inline `failed` was typed `unknown`, which didn't fit.
  - **`Either.sequence` / `Either.sequenceAll`:** the same, for an inline `Either.left` or `Either.right`. Before, a list with no Left in it failed too.

  A literal type still has to be named: where the Left is declared `'x' | 'y'`, write `Either.left<'x' | 'y'>('x')`.

  Three rare forms no longer compile:

  - **A type argument that names `unknown`,** such as `Except.sequence<unknown[]>(…)`. Leave it out, and the types are inferred. The same goes for the two `Either` functions.
  - **`Parameters<typeof Except.sequence>[0]` as the type of a list.** Write `readonly Except<A>[]`. The same goes for the two `Either` functions.
  - **An inline object with a method that uses `this`,** in `Except.sequence` or `Either.sequence`, where the result's type is declared. On TypeScript 5.8, any method or `function` expression does it. Name the type: `Except.ok<User>({ … })`.

  Only the types change; nothing is different at run time.

## 1.0.0

### Major Changes

- 428a680: **1.0: the API is stable.** Nothing is added or removed since 0.9.0, and no code changes.

  - **Stability:** from 1.0, anything removed or changed is first deprecated in a minor release that names the major removing it.
  - **Docs:** the API reference now gives the Haskell counterpart of nearly every member, or says there is none, and the README's API tables name more of them. The README no longer says `State` and `Reader` have `traverse` and `sequence`, and says when `State.of` needs its state type named.
  - **Support:** 1.x is supported; 0.x is not.

  **Breaking changes**

  - None since 0.9.0. From 0.8.0 or earlier, follow [Migrating to 1.0](https://github.com/B-Jones-RFD/func-help#migrating-to-10) in the README.

## 0.9.0

### Minor Changes

- 63f16e8: An inline `failed` in an `IO` or `AsyncIO` list is typed `never` instead of `any`, and an `Either.do` or `Except.do` block can loop any number of times.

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

## 0.8.0

### Minor Changes

- f0f97a1: Settle four names and signatures before 1.0: one type parameter order and one `match` shape, `isFailed` on `Except`, and no second name for `State#run`.

  **Breaking changes**

  - **`Either.right` and `Either.tryCatch` take the Left type first**, as `Either<L, R>` does. Swap the type arguments wherever you name them: `Either.right<number, string>(1)` is now `Either.right<string, number>(1)`, and `Either.tryCatch<number, Error>(effect, onError)` is now `Either.tryCatch<Error, number>(effect, onError)`. Check every such call yourself: one whose two types both accept the value still compiles in the old order, possibly with the wrong type. `Either.right` needs both types or neither. Calls that name no types, and `Either.tryCatch` without `onError`, are unchanged.
  - **`match` has one shape on `Either` and `Except`:** `match<B, C = B>`, where `B` is what the first handler returns and `C` what the second does, and the result is `B | C`. If you named the handlers object's type on `Either#match`, name the result instead, as in `match<string>(…)`, or leave it out. On `Except#match`, handlers that return different types now give their union where one wider type was inferred before; annotate the result or name the type if you relied on that.
  - **`Except#isError` is now `isFailed`.** Rename the call.
  - **`State#toFunction` is removed.** Write `(s) => state.run(s)`.

## 0.7.5

### Patch Changes

- e4abd1d: Docs for patterns that were only knowable from JSDoc or easy to get wrong; no API change.

  - **`Reader#local`:** a README example that turns a handler needing a request id into one that runs with the base environment. `f`'s parameter must be annotated, or `R2` given as a type argument, to change the environment type; with neither, `f` takes the reader's own environment. Type tests now pin each form.
  - **`getOrElse`:** the README and JSDoc for `Either` and `Except` say it takes a function of the failure, unlike Haskell's `fromRight`, which takes a value. For a constant default, write `() => value`.
  - **Non-`Error` throws:** the README states what `Except.tryCatch`, `IO#attempt` and `AsyncIO#attempt` do with a thrown value that is not an `Error`: it becomes `new Error(String(value), { cause: value })`, with a fixed message when `String(value)` throws.
  - **`AsyncIO#attempt`:** a README example that maps the `Except` before `run()`, so the whole pipeline is one chain and one `await`.
  - **Promise values in `AsyncIO`:** the JSDoc for `AsyncIO.of`, `fromExcept` and `map`, and the README, say that a promise value is awaited though the type still says `AsyncIO<Promise<…>>`. Use `AsyncIO.from` for a promise, and `bind` for an async step.

## 0.7.4

### Patch Changes

- 2fcdbfb: Small helpers for glue that callers wrote by hand: lift an `Except` into `IO`, build a failing effect, flatten a nested value, and replace a success value.

  - **`IO.fromExcept`:** lifts an `Except` into `IO`. `run()` gives the ok value, or throws the failure's `Error` itself; it is the inverse of `attempt`, and the synchronous twin of `AsyncIO.fromExcept`.
  - **`IO.failed` / `AsyncIO.failed`:** an effect whose `run()` throws, or rejects with, the given `Error` itself. Nothing happens until `run()`, and `A` defaults to `never`, so the result fits any `IO<A>` or `AsyncIO<A>`. Haskell's `throwIO`, named to match `Except.failed`.
  - **`join`:** a static on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `Reader` that flattens a nested value, the same as `m.bind((inner) => inner)`. `Either.join` keeps one Left type. Haskell's `join`.
  - **`as` / `asUnit`:** instance methods on the same six types that replace the success value with a given value, or with `Unit`, leaving failures, effects, state and environment as they are. `as<B>` takes an explicit type argument to widen, as in `as<Change | undefined>(change)`. Haskell's `<$` and `void`.

## 0.7.3

### Patch Changes

- 83d2f4d: `Either.sequenceAll` collects every failure from an array or tuple of Eithers, for independent checks such as the fields of a form.

  - **`Either.sequenceAll`:** like `Either.sequence`, but returns every Left, in input order, as an array instead of stopping at the first; when every item is Right it gives the same result as `sequence`. A tuple stays a tuple with no `as const`. Haskell's `sequenceA` over `Validation`.

## 0.7.2

### Patch Changes

- 6c374cb: `AsyncIO` runs chains of any depth without overflowing the stack, so a long chain or a recursive loop (retrying, polling, paging) is limited by memory, not the call stack.

  - **`AsyncIO#run`:** handles `map`, `bind`, `tap`, `attempt` and `AsyncIO.do` at any depth, including chains built in a loop. Before, about 9,000 steps overflowed, and the promise `run()` returned rejected with a `RangeError`.
  - **`attempt` at depth:** captures a rejection from anywhere earlier in a deep chain. Before, a deep chain with `attempt` in it could capture the stack overflow itself and give a wrong value with no error.
  - **Recursion through `traverse`, `sequence`, `mapConcurrently` and `concurrently`:** runs at any depth. `traverse` and `sequence` still start their first item before `run()` returns, however deep the recursion. A run nested more than 255 levels deep inside `mapConcurrently` or `concurrently` items starts a microtask later instead of at once, so the stack can't overflow.
  - **A step or item of another kind:** if a `bind` step returns a monad of another kind, or a `traverse` or `sequence` item is one, which only an untyped `Do.run`/`Do.with` or a cast can do, the promise `run()` returns now rejects with a `TypeError`. Before, `run()` called the value's own `run()` and resolved to what it returned.

  Laziness, re-runs, where a rejection surfaces, every signature, and when effects start and callbacks run are unchanged, apart from the nesting limit above and three cases the types don't allow or that are rare: a promise from another realm (an iframe or `vm`) returned by a `from` effect now settles two microtasks later, an effect that returns a plain value now resolves to it, and a synchronous thenable's callbacks now run after `run()` returns.

## 0.7.1

### Patch Changes

- 7a95c35: `IO`, `State` and `Reader` run chains of any depth without overflowing the stack, so a long chain or a recursive loop (retrying, polling, paging) is limited by memory, not the call stack.

  - **`IO`:** `run` handles `map`, `bind`, `tap`, `attempt`, `IO.traverse`, `IO.sequence` and `IO.do` at any depth, including a recursive `bind` loop and recursion through `traverse`. `attempt` captures a throw from anywhere earlier in a deep chain, wrapped as before.
  - **`State`:** `run`, `eval`, `exec` and the function `toFunction` returns handle `map`, `bind`, `get`, `put`, `modify`, `gets` and `State.do` at any depth.
  - **`Reader`:** `run` handles `map`, `bind`, `ask`, `asks`, `local` and `Reader.do` at any depth, putting back the environment when each `local` scope ends.
  - **`bind` with a monad of another kind:** if a `bind` step returns a monad of another kind, which only an untyped `Do.run`/`Do.with` or a cast can do, `run` now throws a `TypeError` naming the expected type. Before, it ran wrongly without an error or failed with an unclear one.

  Laziness, re-runs, where a throw surfaces and every signature are unchanged. `Either` and `Except` are eager, so a recursive loop through their `bind` is still plain JavaScript recursion.

## 0.7.0

### Minor Changes

- 5b5efc3: Remove `IO.fromPromise` and `StateT` before 1.0, so 1.0 doesn't promise them. `State` stays.

  **Breaking changes**

  - **`IO.fromPromise` is removed.** Use `AsyncIO.from(thunk)` for async work, or `IO.from(thunk)` if you really want an `IO<Promise<A>>`.
  - **`StateT` is removed.** Copy `src/monads/StateT.ts` from 0.6.x into your app, changing its `../types.js` and `../utils/Do.js` imports to `@b-jones-rfd/func-help`, or use `State` for the pure part and the wrapped monad for the effect. A typed `StateT` is planned after 1.0.

## 0.6.4

### Patch Changes

- 466f1bc: Add `Reader`: a computation that reads an environment (configuration or services) supplied once, at `run(env)`.

  - **`Reader`:** `Reader.of`, `Reader.ask`, `Reader.asks`, `local`, `map`, `bind`, `run` and `Reader.do`, with `[Symbol.iterator]` for `yield*`. `Reader` is contravariant in its environment (`Reader<in R, out A>`), so a reader over part of an environment fits where the whole is supplied, and `Reader.do` infers the most specific environment the block yields. `local` may also take a different outer environment, as Haskell's `withReader` does.

## 0.6.3

### Patch Changes

- bba5ae9: `sequence` and `traverse` for every type, and concurrent `AsyncIO`: combine many values into one, with tuples typed per position.

  - **`Either`:** `Either.traverse(items, f)` and `Either.sequence(items)`. The first Left stops it; `sequence`'s Left is the union of the items' Lefts, and a tuple gives a tuple.
  - **`Except`:** `Except.traverse` and `Except.sequence`. The first failure stops it; a tuple gives a tuple.
  - **`IO`:** `IO.traverse` and `IO.sequence`, lazy: the items run in order on each `run()`.
  - **`AsyncIO`:** `AsyncIO.traverse` and `AsyncIO.sequence` run the items one after another; `AsyncIO.mapConcurrently` and `AsyncIO.concurrently` run them at the same time, keep input order, reject with the first rejection, and leave no unhandled rejection.

## 0.6.2

### Patch Changes

- f463e63: Error helpers and conversions: work on the failure side, recover from failures, move between the types, and turn a throw back into data.

  - **`Either`:** `mapLeft` (Haskell's `first`), `bimap`, `catchError` (recover from a `Left`; the `Right` type stays the same) and `tap` (a side effect on a `Right`).
  - **`Except`:** `mapError` (Haskell's `withExcept`; `Error` to `Error`), `catchError`, `tap`, `Except.fromEither` (from an `Either` whose `Left` is an `Error`) and `toEither()`. `Except.tryCatch` now also captures a thrown value that can't be turned into a string (an object with no prototype, or one whose `toString` throws), where before it threw.
  - **`IO`:** `attempt()` gives an `IO<Except<A>>`: a throw anywhere earlier in the chain becomes a failure, and `run()` never throws (Haskell's `try`).
  - **`AsyncIO`:** `AsyncIO.fromIO` (lazy; the IO runs on each run), `AsyncIO.fromExcept` (a failure rejects with its `Error`) and `attempt()`, whose `run()` never rejects.

## 0.6.1

### Patch Changes

- 514ed4d: Typed do notation: bound values get their real types and each block returns the concrete monad, with no casts.

  - **`Either.do`:** a `do` block over `Either`. `const x = yield* m` binds the Right value; the first Left stops the block. The Left type is the union of the Left types the block yields.
  - **`Except.do`:** a `do` block over `Except`; the first failure stops the block.
  - **`IO.do`:** a `do` block as an `IO`. Nothing runs until `run()`, and each run starts the block afresh.
  - **`AsyncIO.do`:** a `do` block as an `AsyncIO`, written as a plain generator function; each `yield*` waits for its step.
  - **`State.do`:** a `do` block as a `State`, with the state type inferred from the States it yields.
  - **`StateT.do`:** a `do` block as a `StateT`; takes the wrapped monad's `of`, like every `StateT` constructor.
  - **`[Symbol.iterator]`** on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT`: what lets `yield*` bind them. Spreading one gives a one-element array holding the instance.
  - **`Do.run` / `Do.with`:** for a monad of your own. `yield*` on a monad with the same `[Symbol.iterator]` gives a typed binding, and existing plain `yield` blocks work as before.

## 0.6.0

### Minor Changes

- e85184a: Keep one name for each operation, Haskell's: `bind` for `>>=` and `State.of` for `pure`.

  - **`bind`** is now a method on the prototype of `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT`, rather than a property copied onto every instance. It no longer appears in `Object.keys` or in a spread of an instance.
  - **`Monad<T>`** declares `map` and `bind`.

  **Breaking changes**

  - **`flatMap` is removed** from `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT` (deprecated in 0.5.2). Rename each call to `bind`, which behaves the same.
  - **`State.return` is removed** (deprecated in 0.5.2). Use `State.of`.
  - **`Monad<T>.flatMap` is renamed `bind`.** If you pass a monad of your own to `Do` or `StateT`, rename its `flatMap` method to `bind`.

## 0.5.2

### Patch Changes

- 683c624: Deprecate `flatMap` and `State.return` in favour of their Haskell names. Both are removed in 0.6.0.

  - **`flatMap`** on `Either`, `Except`, `IO`, `AsyncIO`, `State` and `StateT` is deprecated. Use `bind`, which is the same method (Haskell's `>>=`).
  - **`State.return`** is deprecated. Use `State.of` (Haskell's `pure`).
  - **`Monad<T>`:** in 0.6.0 the interface's `flatMap` member is renamed `bind`. If you pass your own monad to `Do` or `StateT`, give it a `bind` method then.

## 0.5.1

### Patch Changes

- 51a1098: Document every export, and rewrite the README.

  - **README:** new sections for Requirements (Node 22.12, the TypeScript window, browsers), Quick start, Usage (one section per module) and API (one table per module). The description names Haskell as the prior art and links to tea-set.
  - **API reference:** every class, static and method has a summary, parameter and return docs, an example, and a category, so the generated reference is grouped by module. Where a name differs from Haskell's, the docs say so.
  - **`Do` and `StateT`:** the docs and examples show the cast to the concrete monad that callers need, because `Do`'s result and `StateT.run` are typed as the `Monad` interface.

## 0.5.0

### Minor Changes

- b5c69e9: Fix bugs in `AsyncIO`, `Do`, `State` and `Except`, and tighten the types of `Either.tryCatch` and `Except.match`.

  - **`AsyncIO.tap`:** a rejected effect no longer causes an unhandled rejection. If the side effect throws, the promise returned by `run()` rejects with that error.
  - **`AsyncIO.run`:** never throws synchronously. An effect that throws before returning a promise now rejects the promise `run()` returns.
  - **`Do`:** a do-block over a lazy monad (`IO`, `AsyncIO`, `State`) runs none of its code until it is run, and gives the same result every time it is run. Before, the code up to the first `yield` ran when the block was built, and a second run returned `undefined`.
  - **`State.of`:** works when passed as a function, for example `Do.with(State.of)`.
  - **`Except`:** success and failure now follow the constructor used, not `instanceof Error`. `Except.ok(error)` is a success. An error from another realm (an iframe) passed to `failed` is a failure. `tryCatch` without `onError` wraps a thrown non-Error in an `Error`, keeping the thrown value as `cause`.
  - **Docs:** each method that runs your function now says where an error it throws surfaces.

  **Breaking changes**

  - **`Either.tryCatch`:** without `onError`, the Left is typed `unknown`. A call that names the error type without converting it, such as `Either.tryCatch<number, MyError>(fn)`, no longer compiles. Pass `onError` to convert the thrown value instead.
  - **`Except.match`:** it now takes a handlers object. Change `except.match(onError, onOk)` to `except.match({ failed: onError, ok: onOk })`, or use `except.fold(onError, onOk)`.

## 0.4.0

### Minor Changes

- 9cd9911: Publish as an ES module only, and require Node 22.12 or later.

  - **ESM only:** the CommonJS build and the `module` field are gone. The package is `"type": "module"` with an `exports` map. On Node 22.12 and later, CommonJS code can still `require()` it.
  - **Node 22.12 or later:** `engines.node` is now `>=22.12.0`. CI tests 22.12.0 and the latest 22, 24 and 26.
  - **Browsers:** the test suite now also runs in Chromium and WebKit, and browsers with Baseline Widely available features are supported.
  - **Types:** the published declarations are checked against the oldest TypeScript in the two-year support window (5.8 today).
  - **Provenance:** releases are published from GitHub Actions with npm provenance.

## 0.3.1

### Patch Changes

- ab1e7ce: Update deployment config

## 0.3.0

### Minor Changes

- f0ecf47: Added AsyncIO monad

## 0.2.1

### Patch Changes

- 7e2c0cd: Add AsyncIO monad

## 0.2.0

### Minor Changes

- c536156: Added Except monad

## 0.1.1

### Patch Changes

- 0644223: Fix test error

## 0.1.0

### Minor Changes

- c3e8bf7: Initial implementation

## 0.0.1

### Patch Changes

- ca43bdf: Publish to NPM
