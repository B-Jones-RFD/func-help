[![CI](https://github.com/B-Jones-RFD/func-help/actions/workflows/main.yml/badge.svg?branch=main)](https://github.com/B-Jones-RFD/func-help/actions/workflows/main.yml)
[![npm version](https://img.shields.io/npm/v/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/func-help)
[![npm unpacked size](https://img.shields.io/npm/unpacked-size/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/func-help)
[![node](https://img.shields.io/node/v/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://nodejs.org)
[![code style: prettier](https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=flat-square)](https://github.com/prettier/prettier)

# func-help

**Haskell-style functional helpers** for TypeScript, as classes: `Either`, `Except`, `IO`, `AsyncIO`, `State`, `StateT`, and `do` notation over generators (`Do`). Each one is a value that describes a computation: failure is carried as data instead of thrown, side effects are held back until you call `run()`, and state is threaded through a chain instead of mutated. Everything is chained with `map` and `flatMap`, so the same habits work across all of them. Names follow Haskell's base and mtl (`Either`, `State.get`/`put`/`modify`/`gets`, `eval`/`exec`, `StateT.lift`); where a name differs, the API tables below give the Haskell name. For The Elm Architecture as plain data (`Cmd`, `Sub`, `Task`, `Maybe`, `Result`), see [@b-jones-rfd/tea-set](https://www.npmjs.com/package/@b-jones-rfd/tea-set); func-help keeps to classes with methods.

## Requirements

- **Node.js 22.12 or later.** The package is ESM only; from 22.12, CommonJS projects can `require()` it too.
- **Browsers with Baseline Widely available features** (supported in Chrome, Edge, Firefox and Safari for at least 30 months).
- **TypeScript (optional):** any release from the last two years.
- Nothing else. There are no runtime dependencies.

## Installation

```sh
npm i @b-jones-rfd/func-help
# or
pnpm add @b-jones-rfd/func-help
# or
yarn add @b-jones-rfd/func-help
```

## Quick start

```ts
import { Either, IO } from '@b-jones-rfd/func-help'

const parseNumber = (s: string): Either<string, number> => {
  const n = Number.parseFloat(s)
  return Number.isNaN(n)
    ? Either.left(`'${s}' is not a number`)
    : Either.right(n)
}

const reciprocal = (n: number): Either<string, number> =>
  n === 0 ? Either.left('division by zero') : Either.right(1 / n)

const describe = (input: string): string =>
  parseNumber(input)
    .flatMap(reciprocal)
    .fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )

// Nothing is printed yet: an IO only describes the effect.
const program: IO<void> = IO.from(() => describe('10'))
  .tap((message) => console.log(message)) // Reciprocal is 0.1
  .flatMap(() => IO.from(() => console.log(describe('abc')))) // Error: 'abc' is not a number

program.run() // now both lines are printed
```

The same program is in [`examples/basic.ts`](https://github.com/B-Jones-RFD/func-help/tree/main/examples/basic.ts). The examples are type-checked with the package but not published.

## Usage

Every type here is a value that describes a computation. `map(f)` transforms the value inside; `flatMap(f)` (also available as `bind`) runs the next step, which returns another value of the same type, and joins the two. `map` obeys the functor laws and `flatMap` the monad laws, so refactoring a chain does not change its result.

The types split in two:

- **Eager: `Either` and `Except`.** Each holds a result that already exists, a success or a failure. A failure short-circuits the rest of a chain, and the functions you pass run at the call that receives them.
- **Lazy: `IO`, `AsyncIO`, `State` and `StateT`.** Each holds a recipe. Building and chaining one runs nothing; your functions run only when you call `run()` (or, for `State` and `StateT`, `eval()` or `exec()`), and they run again on every call.

All of them implement the `Monad<T>` interface (`map` and `flatMap`), which is what `Do` and `StateT` build on.

### Either

`Either<L, R>` is a `Left` holding an `L`, usually an error, or a `Right` holding an `R`, the success. `map` and `flatMap` work on the `Right`; a `Left` passes through untouched. Build one with `left`, `right` or `of`, convert with `fromNullable` and `tryCatch`, and get a plain value back with `fold`, `match` or `getOrElse`.

```ts
import { Either } from '@b-jones-rfd/func-help'

const readPort = (setting: string | undefined): number =>
  Either.fromNullable(setting, () => 'PORT is not set')
    .map(Number)
    .getOrElse(() => 3000)

readPort(undefined) // 3000

// Without onError, the Left is whatever was thrown, typed unknown.
const raw: Either<unknown, unknown> = Either.tryCatch((): unknown =>
  JSON.parse('{ not json')
)

// With onError, you choose the Left type.
const parsed: Either<string, unknown> = Either.tryCatch(
  (): unknown => JSON.parse('{ not json'),
  (e) => (e instanceof Error ? e.message : String(e))
)

const message = parsed.match({
  left: (err: string) => `Invalid JSON: ${err}`,
  right: (value: unknown) => `Parsed ${typeof value}`,
})
```

`isLeft()` and `isRight()` are type guards, and `swap()` exchanges the two sides.

**Where a throw surfaces:** a function you pass to `map`, `flatMap`, `fold`, `match`, `getOrElse` or `fromNullable` that throws propagates synchronously from that call; it is not captured as a `Left`. Only `tryCatch` captures throws, and only from `effect`: if `onError` throws, that error propagates from `tryCatch`.

### Except

`Except<A>` is `Either` with the failure fixed to `Error`: a failure holding an `Error`, or a success holding an `A`. Build one with `ok`, `failed` or `of`, and get a plain value back with `fold`, `match` (which takes `{ failed, ok }`) or `getOrElse`.

```ts
import { Except } from '@b-jones-rfd/func-help'

const parsePort = (s: string): Except<number> => {
  const n = Number.parseInt(s, 10)
  return Number.isNaN(n)
    ? Except.failed(new Error(`'${s}' is not a port`))
    : Except.ok(n)
}

const label = parsePort('8080').match({
  failed: (e) => `Error: ${e.message}`,
  ok: (port) => `Listening on ${port}`,
})

// A thrown value that is not an Error is wrapped in one, with the original as its cause.
const config = Except.tryCatch((): unknown => JSON.parse('{ not json'))
config.isError() // true
```

**Where a throw surfaces:** the same as `Either`. A function you pass to `map`, `flatMap`, `fold`, `match`, `getOrElse` or `fromNullable` that throws propagates from that call and is not captured as a failure. Only `tryCatch` captures throws, and only from `effect`.

### IO

`IO<A>` wraps a synchronous side effect. `IO.from(effect)` holds the effect without running it, `IO.of(value)` lifts a plain value, and `tap` runs an extra effect while keeping the value. Nothing runs until `run()`, and each `run()` runs the whole chain again.

```ts
import { IO } from '@b-jones-rfd/func-help'

const now: IO<Date> = IO.from(() => new Date())
const log = (msg: string): IO<void> => IO.from(() => console.log(msg))

const showTime: IO<void> = now.map((date) => date.toISOString()).flatMap(log)

showTime.run() // prints the time
showTime.run() // prints it again, with a new time
```

`IO.fromPromise(thunk)` gives an `IO<Promise<A>>`, for composing with other `IO` actions before the promise is awaited. Use `AsyncIO` when the chain itself is asynchronous.

**Where a throw surfaces:** a throw in the effect or in a function you pass to `map`, `flatMap` or `tap` is thrown from `run()`, not from the call that built the `IO`.

### AsyncIO

`AsyncIO<A>` is `IO` for asynchronous effects: `AsyncIO.from(effect)` holds a function that returns a promise, and `run()` returns a `Promise<A>`. Each step waits for the one before it.

```ts
import { AsyncIO } from '@b-jones-rfd/func-help'

type User = { id: string; name: string }

const loadUser = (id: string): AsyncIO<User> =>
  AsyncIO.from(async () => ({ id, name: 'Ada' }))

const greeting: AsyncIO<string> = loadUser('1')
  .map((user) => `Hello, ${user.name}`)
  .tap((text) => console.log(text))

await greeting.run() // 'Hello, Ada'

// Even a synchronous throw becomes a rejection: run() itself never throws.
const broken = AsyncIO.from<number>(() => {
  throw new Error('boom')
})
await broken.run().catch((e: unknown) => console.error(e))
```

**Where a throw surfaces:** every error, including a synchronous throw from the `from` effect and a throw in a function you pass to `map`, `flatMap` or `tap`, rejects the promise `run()` returns. `run()` never throws.

### State

`State<S, A>` is a computation that reads and updates a state of type `S` and produces an `A`. `State.get` reads the state, `State.put` replaces it, `State.modify` transforms it and `State.gets` projects a value from it. Nothing runs until you give it a starting state: `run(initial)` returns the pair `[result, finalState]`, `eval(initial)` the result only and `exec(initial)` the final state only.

```ts
import { State } from '@b-jones-rfd/func-help'

const increment = State.modify<number>((n) => n + 1)
const describeCount = State.gets<number, string>((n) => `count is ${n}`)

const program: State<number, string> = increment
  .flatMap(() => increment)
  .flatMap(() => describeCount)

program.run(0) // ['count is 2', 2]
program.eval(0) // 'count is 2'
program.exec(10) // 12
```

`State.return` (also `State.of`) lifts a value without touching the state, and `toFunction()` gives the underlying `(state) => [result, state]` function.

**Where a throw surfaces:** a throw in a function you pass to `map`, `flatMap`, `modify` or `gets` is thrown from `run()`, `eval()` or `exec()`, not from the call that built the `State`.

### StateT

`StateT<S, A>` adds `State`'s threaded state on top of another monad, such as `Either`, `Except`, `IO` or `AsyncIO`. Every constructor takes that monad's `of` function, typed `<T>(value: T) => Monad<T>`. `StateT.lift` brings a value of the wrapped monad into the chain, so a `Left` from a lifted `Either` stops the chain the way it would in `Either`.

`run`, `eval` and `exec` return the wrapped monad typed as `Monad<…>`, not as `Either` or `IO`, because TypeScript cannot carry the wrapped type through. Cast the result back to the type you wrapped:

```ts
import { Either, StateT } from '@b-jones-rfd/func-help'
import type { Monad, StatePair } from '@b-jones-rfd/func-help'

const ofEither = <T>(value: T): Monad<T> => Either.of(value)

const checkLimit = (n: number): StateT<number, number> =>
  StateT.lift<number, number>(
    n > 10 ? Either.left<string, number>('over the limit') : Either.of(n),
    ofEither
  )

const program: StateT<number, number> = StateT.modify<number>(
  (n) => n + 1,
  ofEither
)
  .flatMap(() => StateT.get<number>(ofEither))
  .flatMap(checkLimit)

const result = program.run(5) as Either<string, StatePair<number, number>>

result.fold(
  (err) => console.error(err),
  ([count, finalState]) => console.log(count, finalState) // 6 6
)
```

`StatePair<S, A>` is `[A, S]`: the result comes first, then the state.

**Where a throw surfaces:** a throw in a function you pass to `map`, `flatMap`, `modify` or `gets` surfaces when the `StateT` is run (`run()`, `eval()` or `exec()`), the way the wrapped monad surfaces a throw from its own `map`/`flatMap`: at once for `Either` or `Except`, or when the returned `IO` is run.

### Do

`Do` gives you Haskell's `do` notation through generators. Pass the monad's `of` to `Do.with` to get a runner, then write the block as a generator function: each `yield` unwraps a monadic value, and the generator's `return` value becomes the result. `Do.run(of, gen)` does the same in one call. The block starts inside the monad, so with a lazy monad (`IO`, `AsyncIO`, `State`) none of it runs until the result is run, and each run starts the generator afresh.

The result is typed `Monad<A>`, so cast it to the concrete type, and annotate each yielded value, since TypeScript types a `yield` as `any`:

```ts
import { Do, Either, IO } from '@b-jones-rfd/func-help'

const DoIO = Do.with(IO.of)

const sum = DoIO(function* () {
  const a: number = yield IO.of(1)
  const b: number = yield IO.from(() => 2)
  return a + b
}) as IO<number>

sum.run() // 3

const DoEither = Do.with(Either.of)

const checked = DoEither(function* () {
  const a: number = yield Either.right<number, string>(1)
  const b: number = yield Either.left<string, number>('no b')
  return a + b // never reached
}) as Either<string, number>

checked.getOrElse(() => 0) // 0
```

**Where a throw surfaces:** a throw in the generator surfaces the way the underlying monad surfaces a throw in `flatMap`: from `run()` for `IO` or `State`, as a rejection of `run()`'s promise for `AsyncIO`, and from the `Do` call itself for `Either` or `Except`.

## API

Full generated reference:
**[b-jones-rfd.github.io/func-help](https://b-jones-rfd.github.io/func-help/)**.

Everything is exported from the root entry. The modules are small, and `sideEffects: false` lets bundlers drop the ones you don't import.

### Either

| Export                | Kind            | Summary                                                                                                                    |
| --------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Either`              | class           | A `Left<L>` (usually an error) or a `Right<R>` (a success). Haskell's `Either l r`.                                        |
| `Either.left`         | static method   | Construct a `Left`. Haskell's `Left`.                                                                                      |
| `Either.right`        | static method   | Construct a `Right`. Haskell's `Right`.                                                                                    |
| `Either.of`           | static method   | Lift a value into a `Right`. Haskell's `pure`.                                                                             |
| `Either.fromNullable` | static method   | `null` or `undefined` becomes a `Left` from `onNull()`; anything else is a `Right`.                                        |
| `Either.tryCatch`     | static method   | Run `effect`: its result is a `Right`, a throw is a `Left` (`unknown`, or mapped by `onError`).                            |
| `isLeft`              | instance method | Type guard: narrows to the `Left` side.                                                                                    |
| `isRight`             | instance method | Type guard: narrows to the `Right` side.                                                                                   |
| `map`                 | instance method | Apply `f` to a `Right`; a `Left` passes through. Haskell's `fmap`.                                                         |
| `flatMap`             | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns an `Either`; a `Left` short-circuits. Haskell's `>>=`. |
| `bind`                | instance method | Alias of `flatMap`.                                                                                                        |
| `fold`                | instance method | Collapse to one value with `onLeft` or `onRight`. Haskell's `either`.                                                      |
| `match`               | instance method | Collapse to one value with handlers `{ left, right }`.                                                                     |
| `getOrElse`           | instance method | The `Right` value, or `fallback(left)`. Haskell's `fromRight`, with a function.                                            |
| `swap`                | instance method | Exchange `Left` and `Right`.                                                                                               |

### Except

| Export                | Kind            | Summary                                                                                                                     |
| --------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Except`              | class           | A failure holding an `Error`, or a success holding an `A`. Like mtl's `Except`, with `Error` fixed.                         |
| `Except.failed`       | static method   | Construct a failure. Haskell's `throwError`.                                                                                |
| `Except.ok`           | static method   | Construct a success.                                                                                                        |
| `Except.of`           | static method   | Lift a value into a success. Haskell's `pure`.                                                                              |
| `Except.fromNullable` | static method   | `null` or `undefined` becomes a failure from `onNull()`; anything else is a success.                                        |
| `Except.tryCatch`     | static method   | Run `effect`: its result is a success, a throw is a failure (non-`Error` throws are wrapped).                               |
| `isError`             | instance method | `true` for a failure.                                                                                                       |
| `isOk`                | instance method | `true` for a success.                                                                                                       |
| `map`                 | instance method | Apply `f` to a success; a failure passes through. Haskell's `fmap`.                                                         |
| `flatMap`             | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns an `Except`; a failure short-circuits. Haskell's `>>=`. |
| `bind`                | instance method | Alias of `flatMap`.                                                                                                         |
| `fold`                | instance method | Collapse to one value with `onError` or `onSuccess`.                                                                        |
| `match`               | instance method | Collapse to one value with handlers `{ failed, ok }`.                                                                       |
| `getOrElse`           | instance method | The success value, or `fallback(error)`.                                                                                    |

### IO

| Export           | Kind            | Summary                                                                                       |
| ---------------- | --------------- | --------------------------------------------------------------------------------------------- |
| `IO`             | class           | A synchronous side effect, run only by `run()`. Haskell's `IO a`.                             |
| `IO.of`          | static method   | Lift a value into `IO`. Haskell's `pure`.                                                     |
| `IO.from`        | static method   | Wrap a side effect without running it.                                                        |
| `IO.fromPromise` | static method   | Wrap a promise-returning effect as an `IO<Promise<A>>`.                                       |
| `run`            | instance method | Run the effect and return its result. Runs the whole chain on every call.                     |
| `map`            | instance method | Transform the result. Haskell's `fmap`.                                                       |
| `flatMap`        | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns an `IO`. Haskell's `>>=`. |
| `bind`           | instance method | Alias of `flatMap`.                                                                           |
| `tap`            | instance method | Run an extra side effect with the result, keeping the result.                                 |

### AsyncIO

| Export         | Kind            | Summary                                                                                            |
| -------------- | --------------- | -------------------------------------------------------------------------------------------------- |
| `AsyncIO`      | class           | An asynchronous side effect, run only by `run()`.                                                  |
| `AsyncIO.of`   | static method   | Lift a value into `AsyncIO`. Haskell's `pure`.                                                     |
| `AsyncIO.from` | static method   | Wrap a promise-returning effect without running it.                                                |
| `run`          | instance method | Run the effect and return a promise of its result. Never throws; every error rejects.              |
| `map`          | instance method | Transform the result once it resolves. Haskell's `fmap`.                                           |
| `flatMap`      | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns an `AsyncIO`. Haskell's `>>=`. |
| `bind`         | instance method | Alias of `flatMap`.                                                                                |
| `tap`          | instance method | Run an extra side effect with the result, keeping the result.                                      |

### State

| Export         | Kind            | Summary                                                                                                      |
| -------------- | --------------- | ------------------------------------------------------------------------------------------------------------ |
| `State`        | class           | A computation over a state `S` that produces an `A`. Haskell's `State s a`.                                  |
| `State.return` | static method   | Deprecated: use `State.of`; removed in 0.6.0. Lift a value, leaving the state unchanged. Haskell's `return`. |
| `State.of`     | static method   | Same as `State.return`. Haskell's `pure`.                                                                    |
| `State.get`    | static method   | Produce the current state.                                                                                   |
| `State.put`    | static method   | Replace the state.                                                                                           |
| `State.modify` | static method   | Transform the state with `f`.                                                                                |
| `State.gets`   | static method   | Produce a value projected from the state with `f`.                                                           |
| `map`          | instance method | Transform the result. Haskell's `fmap`.                                                                      |
| `flatMap`      | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns a `State`. Haskell's `>>=`.              |
| `bind`         | instance method | Alias of `flatMap`.                                                                                          |
| `run`          | instance method | Run from `initial`, returning `[result, finalState]`. Haskell's `runState`.                                  |
| `eval`         | instance method | Run from `initial`, returning the result only. Haskell's `evalState`.                                        |
| `exec`         | instance method | Run from `initial`, returning the final state only. Haskell's `execState`.                                   |
| `toFunction`   | instance method | The underlying `(state) => [result, state]` function.                                                        |

### StateT

| Export          | Kind            | Summary                                                                                          |
| --------------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `StateT`        | class           | `State` on top of another monad, given by its `of`. Haskell's `StateT s m a`.                    |
| `StateT.of`     | static method   | Lift a value, leaving the state unchanged. Haskell's `pure`.                                     |
| `StateT.lift`   | static method   | Bring a value of the wrapped monad into `StateT`, keeping the state. Haskell's `lift`.           |
| `StateT.get`    | static method   | Produce the current state.                                                                       |
| `StateT.put`    | static method   | Replace the state.                                                                               |
| `StateT.modify` | static method   | Transform the state with `f`.                                                                    |
| `StateT.gets`   | static method   | Produce a value projected from the state with `f`.                                               |
| `map`           | instance method | Transform the result. Haskell's `fmap`.                                                          |
| `flatMap`       | instance method | Deprecated: use `bind`; removed in 0.6.0. Chain a step that returns a `StateT`. Haskell's `>>=`. |
| `bind`          | instance method | Alias of `flatMap`.                                                                              |
| `run`           | instance method | Run from `initial`: `Monad<[result, finalState]>`, cast by the caller. Haskell's `runStateT`.    |
| `eval`          | instance method | Run from `initial`: `Monad<result>`, cast by the caller. Haskell's `evalStateT`.                 |
| `exec`          | instance method | Run from `initial`: `Monad<finalState>`, cast by the caller. Haskell's `execStateT`.             |

### Do

| Export    | Kind          | Summary                                                                                       |
| --------- | ------------- | --------------------------------------------------------------------------------------------- |
| `Do`      | class         | `do` notation over generators, for any monad given by its `of`.                               |
| `Do.run`  | static method | Turn `of` and a generator into one `Monad<A>` for the whole block; the caller casts it.       |
| `Do.with` | static method | Fix `of`, returning a runner that takes the generator. The result is `Monad<A>`, as `Do.run`. |

### Types

| Export            | Kind      | Summary                                                                    |
| ----------------- | --------- | -------------------------------------------------------------------------- |
| `Monad<T>`        | interface | Anything with `map` and `flatMap`; what `Do` and `StateT` build on.        |
| `Effect<A>`       | type      | A synchronous effect: `() => A`.                                           |
| `AsyncEffect<A>`  | type      | An asynchronous effect: `() => Promise<A>`.                                |
| `StatePair<S, A>` | type      | The pair a state computation produces: `[result, state]`, result first.    |
| `Unit`            | type      | `void`: the result of an effect run only for what it does. Haskell's `()`. |

## Contributing

This is a personal project maintained for my own work and is not accepting
contributions. Bug reports via
[issues](https://github.com/B-Jones-RFD/func-help/issues) are welcome;
security problems go through [private reporting](SECURITY.md).

If you want to build it locally:

```sh
pnpm install
pnpm dev        # vitest in watch mode
pnpm run ci     # lint, test (including type tests), build, package checks
pnpm run docs   # generate the API reference into docs/
```

The tests also run in Chromium and WebKit. Install those browsers once with
`pnpm exec playwright install chromium webkit`, then run
`pnpm run test:browser`.

## Versioning

[SemVer](https://semver.org/). A change to an exported type is treated as an API change. See the [CHANGELOG](CHANGELOG.md) for release notes and breaking changes.

## License

[MIT](LICENSE).
