[![CI](https://github.com/B-Jones-RFD/func-help/actions/workflows/main.yml/badge.svg?branch=main)](https://github.com/B-Jones-RFD/func-help/actions/workflows/main.yml)
[![npm version](https://img.shields.io/npm/v/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/func-help)
[![npm unpacked size](https://img.shields.io/npm/unpacked-size/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://www.npmjs.com/package/@b-jones-rfd/func-help)
[![node](https://img.shields.io/node/v/%40b-jones-rfd%2Ffunc-help?style=flat-square)](https://nodejs.org)
[![code style: prettier](https://img.shields.io/badge/code_style-prettier-ff69b4.svg?style=flat-square)](https://github.com/prettier/prettier)

# func-help

**Haskell-style functional helpers** for TypeScript, as classes: `Either`, `Except`, `IO`, `AsyncIO`, `State`, `Reader`, and `do` notation over generators (`Either.do`, `IO.do`, …). Each one is a value that describes a computation: failure is carried as data instead of thrown, side effects are held back until you call `run()`, state is threaded through a chain instead of mutated, and configuration is read from an environment supplied once. Everything is chained with `map` and `bind`, so the same habits work across all of them. Names follow Haskell's base and mtl (`Either`, `State.get`/`put`/`modify`/`gets`, `eval`/`exec`, `Reader.ask`/`asks`/`local`); where a name differs, the API tables below give the Haskell name. For The Elm Architecture as plain data (`Cmd`, `Sub`, `Task`, `Maybe`, `Result`), see [@b-jones-rfd/tea-set](https://www.npmjs.com/package/@b-jones-rfd/tea-set); func-help keeps to classes with methods.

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
    .bind(reciprocal)
    .fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )

// Nothing is printed yet: an IO only describes the effect.
const program: IO<void> = IO.from(() => describe('10'))
  .tap((message) => console.log(message)) // Reciprocal is 0.1
  .bind(() => IO.from(() => console.log(describe('abc')))) // Error: 'abc' is not a number

program.run() // now both lines are printed
```

The same program is in [`examples/basic.ts`](https://github.com/B-Jones-RFD/func-help/tree/main/examples/basic.ts). The examples are type-checked with the package but not published.

## Usage

Every type here is a value that describes a computation. `map(f)` transforms the value inside; `bind(f)` (Haskell's `>>=`) runs the next step, which returns another value of the same type, and joins the two. `map` obeys the functor laws and `bind` the monad laws, so refactoring a chain does not change its result.

The types split in two:

- **Eager: `Either` and `Except`.** Each holds a result that already exists, a success or a failure. A failure short-circuits the rest of a chain, and the functions you pass run at the call that receives them. So a recursive loop through `bind` on either one, or a `do` block that calls itself, is plain JavaScript recursion, limited by the call stack like any other. A loop inside one `Either.do` or `Except.do` block is not limited: it can `yield*` any number of times.
- **Lazy: `IO`, `AsyncIO`, `State` and `Reader`.** Each holds a recipe. Building and chaining one runs nothing; your functions run only when you call `run()` (or, for `State`, `eval()` or `exec()`; for `Reader`, `run(env)`), and they run again on every call. `IO`, `AsyncIO`, `State` and `Reader` run a chain of any depth without growing the stack, so a long chain or a recursive loop (retrying, polling, paging) is limited by memory, not the call stack.

All of them implement the `Monad<T>` interface (`map` and `bind`), which is what `Do` builds on.

### Either

`Either<L, R>` is a `Left` holding an `L`, usually an error, or a `Right` holding an `R`, the success. `map` and `bind` work on the `Right`; a `Left` passes through untouched. Build one with `left`, `right` or `of`, convert with `fromNullable` and `tryCatch`, and get a plain value back with `fold`, `match` or `getOrElse`.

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

The failure side has its own operations. `mapLeft` changes the `Left` and `bimap` maps both sides at once. `catchError` recovers from a `Left` with a handler that returns another `Either` of the same `Right` type. `tap` runs a side effect on a `Right` and keeps the value.

```ts
import { Either } from '@b-jones-rfd/func-help'

const parsePort = (s: string): Either<string, number> =>
  /^\d+$/.test(s)
    ? Either.right(Number(s))
    : Either.left(`'${s}' is not a port`)

const port: Either<Error, number> = parsePort('http')
  .catchError(() => parsePort('8080')) // fall back to a default
  .mapLeft((message) => new Error(message))
  .tap((n) => console.log(`using port ${n}`))
```

**Where a throw surfaces:** a function you pass to `map`, `bind`, `tap`, `mapLeft`, `bimap`, `catchError`, `fold`, `match`, `getOrElse` or `fromNullable` that throws propagates synchronously from that call; it is not captured as a `Left`. Only `tryCatch` captures throws, and only from `effect`: if `onError` throws, that error propagates from `tryCatch`. A function you pass to `Either.traverse` that throws propagates from that call too.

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
config.isFailed() // true
```

`mapError` changes the `Error` (to another `Error`), `catchError` recovers from a failure with a handler that returns another `Except` of the same type, and `tap` runs a side effect on a success. `Except.fromEither` turns an `Either` whose `Left` is an `Error` into an `Except`, and `toEither()` goes back; from an `Either`, `mapLeft` can change the error to a type that isn't an `Error`, which `mapError` can't.

```ts
import { Either, Except } from '@b-jones-rfd/func-help'

const port: Except<number> = Except.fromEither(
  Either.left<string, number>('PORT is not set').mapLeft((m) => new Error(m))
)
  .mapError((e) => new Error(`loading config: ${e.message}`, { cause: e }))
  .catchError(() => Except.ok(3000))

const reason: Either<string, number> = Except.failed<number>(new Error('bad'))
  .toEither()
  .mapLeft((e) => e.message)
```

**Where a throw surfaces:** the same as `Either`. A function you pass to `map`, `bind`, `tap`, `mapError`, `catchError`, `fold`, `match`, `getOrElse` or `fromNullable` that throws propagates from that call and is not captured as a failure. Only `tryCatch` captures throws, and only from `effect`; without `onError`, a thrown value that is not an `Error` becomes `new Error(String(value), { cause: value })`, or an `Error` with the message `'Non-Error value thrown'` and the same `cause` when `String(value)` itself throws. A function you pass to `Except.traverse` that throws propagates from that call too.

### IO

`IO<A>` wraps a synchronous side effect. `IO.from(effect)` holds the effect without running it, `IO.of(value)` lifts a plain value, and `tap` runs an extra effect while keeping the value. Nothing runs until `run()`, and each `run()` runs the whole chain again.

```ts
import { IO } from '@b-jones-rfd/func-help'

const now: IO<Date> = IO.from(() => new Date())
const log = (msg: string): IO<void> => IO.from(() => console.log(msg))

const showTime: IO<void> = now.map((date) => date.toISOString()).bind(log)

showTime.run() // prints the time
showTime.run() // prints it again, with a new time
```

`attempt()` turns a throw back into data: it gives an `IO<Except<A>>` whose `run()` never throws.

```ts
import { IO } from '@b-jones-rfd/func-help'

const readConfig = IO.from((): string => {
  throw new Error('no config file')
})

readConfig
  .attempt()
  .run()
  .fold(
    (e) => `failed: ${e.message}`,
    (text) => text
  ) // 'failed: no config file'
```

`IO.failed(error)` is an `IO` whose `run()` throws `error`, and `IO.fromExcept(except)` lifts an `Except`: ok gives its value, and a failure throws its `Error`. `IO.fromExcept` undoes `attempt`, so a step that may fail ends without a `throw` inside `map`.

```ts
import { Except, IO } from '@b-jones-rfd/func-help'

const commit = (ok: boolean): IO<number> =>
  IO.fromExcept(ok ? Except.ok(1) : Except.failed(new Error('rolled back')))

commit(false).attempt().run() // a failed Except holding the 'rolled back' Error
```

**Where a throw surfaces:** a throw in the effect or in a function you pass to `map`, `bind` or `tap` is thrown from `run()`, not from the call that built the `IO`. `IO.failed`, and `IO.fromExcept` of a failure, throw the `Error` itself from `run()`, on every run. After `attempt()`, a throw anywhere earlier in the chain becomes a failed `Except` instead, and a thrown value that is not an `Error` becomes `new Error(String(value), { cause: value })`, or an `Error` with the message `'Non-Error value thrown'` and the same `cause` when `String(value)` itself throws. A function chained after `attempt()` throws from `run()` as usual, and a promise an `IO` returns is not awaited, so its rejection is not captured; use `AsyncIO` for that. For `IO.traverse` and `IO.sequence`, a throw from `f` or from an item is thrown from `run()`, and the items after it don't run.

### AsyncIO

`AsyncIO<A>` is `IO` for asynchronous effects: `AsyncIO.from(effect)` holds a function that returns a promise, and `run()` returns a `Promise<A>`. Each step waits for the one before it. A chain of any depth runs without growing the stack; a run nested more than 255 levels deep (an `AsyncIO` run inside a `mapConcurrently` item, inside another, and so on) starts a microtask later instead of at once.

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

`tap` is for synchronous side effects. It ignores what its function returns, so a promise from an `async` function is not awaited, and its rejection goes unhandled. For an async effect that keeps the value, use `bind((a) => AsyncIO.from(() => save(a)).as(a))`.

`AsyncIO.fromIO(io)` lifts an `IO`, which runs each time the `AsyncIO` runs. `AsyncIO.fromExcept(except)` lifts an `Except`: a failure rejects with its `Error` itself. `AsyncIO.failed(error)` is an `AsyncIO` whose `run()` rejects with `error`, the same as `AsyncIO.fromExcept(Except.failed(error))`; no rejected promise exists until `run()`. `attempt()` turns a rejection back into data, giving an `AsyncIO<Except<A>>` whose `run()` never rejects.

```ts
import { AsyncIO } from '@b-jones-rfd/func-help'

const fetchUser = AsyncIO.from((): Promise<string> =>
  Promise.reject(new Error('offline'))
)

const result = await fetchUser.attempt().run()
result.fold(
  (e) => `failed: ${e.message}`,
  (name) => name
) // 'failed: offline'
```

To keep the whole pipeline in one chain with one `await`, convert the `Except` with `map` before `run()`, rather than awaiting `attempt().run()` halfway and converting afterwards:

```ts
import { AsyncIO, type Either } from '@b-jones-rfd/func-help'

const fetchUser = AsyncIO.from((): Promise<string> =>
  Promise.reject(new Error('offline'))
)

const user: Either<string, string> = await fetchUser
  .attempt()
  .map((result) => result.toEither().mapLeft((e) => e.message))
  .run() // Left('offline')
```

**Where a throw surfaces:** `AsyncIO.failed` rejects with its `Error` itself. Every error, including a synchronous throw from the `from` effect, a throw from an IO lifted with `fromIO`, and a throw in a function you pass to `map`, `bind` or `tap`, rejects the promise `run()` returns. `run()` never throws. After `attempt()`, every such error becomes a failed `Except` instead (a value that is not an `Error` becomes `new Error(String(value), { cause: value })`, or an `Error` with the message `'Non-Error value thrown'` and the same `cause` when `String(value)` itself throws), and a function chained after `attempt()` rejects as usual. For the many-value statics, a throw from `f` or a rejected item rejects `run()`: `traverse` and `sequence` don't start the items after it, and `mapConcurrently` and `concurrently` reject with the first rejection in time while the rest keep running.

### Moving between types

The types convert into one another along one route, from synchronous and pure to asynchronous:

- **`Either` to `Except`:** `mapLeft` the `Left` to an `Error`, then `Except.fromEither`. `toEither()` goes back.
- **`IO` to `AsyncIO`:** `AsyncIO.fromIO`.
- **`Except` to `IO`:** `IO.fromExcept`; a failure throws its `Error` from `run()`.
- **`Except` to `AsyncIO`:** `AsyncIO.fromExcept`; a failure rejects with its `Error`.
- **Back to data:** `attempt()` on an `IO` or `AsyncIO` turns a throw or rejection into a failed `Except`.

There is no `AsyncIO.fromEither`, because a `Left` need not be an `Error`, and a promise rejected with something else loses its stack. Go through `Except`. A promise value given to `AsyncIO.of`, lifted with `fromIO` or `fromExcept`, or returned from a `map` function is awaited, but the type still says `AsyncIO<Promise<…>>`; lift an `IO<Promise<A>>` with `AsyncIO.from(() => io.run())`, and write an async step as `bind((a) => AsyncIO.from(() => …))`.

[`examples/pipeline.ts`](examples/pipeline.ts) runs a pipeline through all four: an `IO` reads a setting, an `Either` parses it, `Except` carries the error into `AsyncIO`, and `attempt` folds the outcome into a message. `connectResult` runs the same pipeline to an `Either`, mapped before `run()`, in one chain.

### Combining many values

`Either`, `Except`, `IO` and `AsyncIO` have `traverse(items, f)` and `sequence(items)` as statics (Haskell's `traverse` and `sequence`). `traverse` applies `f` to each item (`f` also gets the index, as with `Array#map`) and collects the results into one value of the type; `sequence` does the same for an array that already holds the values. An empty array gives `[]`, results keep input order, and `traverse(xs, f)` is `sequence(xs.map(f))`.

```ts
import { Either, Except, IO } from '@b-jones-rfd/func-help'

const parsePort = (s: string): Either<string, number> =>
  /^\d+$/.test(s)
    ? Either.right(Number(s))
    : Either.left(`'${s}' is not a port`)

Either.traverse(['80', '443'], parsePort) // Right([80, 443])
Either.traverse(['80', 'http'], parsePort) // Left("'http' is not a port")

// A tuple stays a tuple, typed per position, with no `as const`.
const address = Except.sequence([Except.ok('localhost'), Except.ok(8080)])
// Except<[string, number]>

const reads = IO.sequence([IO.from(() => 'a'), IO.from(() => 1)])
reads.run() // ['a', 1]; nothing ran until here
```

- **`Either` and `Except`** stop at the first failure, and `f` is not called for the items after it. `Either.sequence`'s Left is the union of the items' Left types. `Either.sequenceAll`, below, collects every failure instead.
- **`IO` and `AsyncIO`** are lazy: nothing runs, and `f` is not called, until `run()`, and every `run()` runs every item again. The array is copied when the value is built.
- **`sequence` keeps a tuple's shape:** `[Either<string, number>, Either<HostError, string>]` gives `Either<string | HostError, [number, string]>`. An array gives an array. The result is a new, mutable array.

`Either.sequenceAll(items)` is `Either.sequence` for independent checks, such as the fields of a form, where the caller wants every failure at once. It collects every Left, in input order, and returns them as an array for you to combine (with `mapLeft` or `bimap`); when every item is Right it gives the same result as `sequence`. A tuple stays a tuple with no `as const`, the Left array's element is the union of the items' Left types, and it calls no caller code, so it never throws. It is Haskell's `sequenceA` over `Validation [e]` (the `validation` package); func-help has no `Validation` type.

```ts
import { Either } from '@b-jones-rfd/func-help'

type FieldError = { field: string; message: string }

const checkName = (s: string): Either<FieldError, string> =>
  s ? Either.right(s) : Either.left({ field: 'name', message: 'is required' })
const checkAge = (n: number): Either<FieldError, number> =>
  n >= 0
    ? Either.right(n)
    : Either.left({ field: 'age', message: 'must not be negative' })

const validate = (name: string, age: number) =>
  Either.sequenceAll([checkName(name), checkAge(age)]).bimap(
    (errors) => errors.map((e) => `${e.field} ${e.message}`).join('; '),
    ([n, a]) => ({ name: n, age: a }) // n: string, a: number
  )

validate('Ada', 36) // Right({ name: 'Ada', age: 36 })
validate('', -1) // Left('name is required; age must not be negative')
```

`AsyncIO.traverse` and `AsyncIO.sequence` run the items one after another: each starts only after the one before resolves, and the first rejection stops the rest. To run them at the same time, use `AsyncIO.mapConcurrently(items, f)` and `AsyncIO.concurrently(items)` (from Haskell's `async` package):

```ts
import { AsyncIO } from '@b-jones-rfd/func-help'

const loadUser = AsyncIO.from(() => Promise.resolve({ name: 'Ada' }))
const loadTheme = AsyncIO.from(() => Promise.resolve('dark'))

const [user, theme] = await AsyncIO.concurrently([loadUser, loadTheme]).run()
```

- Every item starts at once, with no limit, and the results keep input order, not the order they finish.
- The first rejection in time rejects `run()`, as with `Promise.all`. The others keep running, because `AsyncIO` has no cancellation, and their rejections are observed, so none goes unhandled. A synchronous throw from `f` counts as that item's rejection.
- Haskell's `concurrently` takes two actions and returns a pair; this one takes any number, typed per position.

[`examples/many.ts`](examples/many.ts) runs each of these, including a form validated with `Either.sequenceAll`, and shows `traverse` taking the sum of the delays where `mapConcurrently` takes about the longest.

### Flattening and replacing values

Every type has a static `join` and two instance methods, `as` and `asUnit`:

- **`T.join(nested)`** flattens a `T` holding a `T` into one, as `nested.bind((inner) => inner)` does. For `Either` and `Except` the outer failure wins, then the inner one; `IO` and `AsyncIO` run the outer effect, then the inner one; `State` threads the state through both; `Reader` gives both the same environment. `Either.join` keeps one Left type: an inner Left that is a subtype of the outer one is widened to it, and an unrelated one is a type error. It is Haskell's `join`, as a static like `sequence`, because a method can't require its value to be a `T` itself.
- **`m.as(value)`** replaces the success value, as `m.map(() => value)` does, leaving failures, effects, state and environment as they are. Give the type argument to widen: `applied.as<Change | undefined>(change)`. It is Haskell's `<$`; operators aren't available, so it takes the name PureScript and fp-ts use.
- **`m.asUnit()`** replaces the success value with `undefined`, typed as the exported `Unit`. It is Haskell's `void`, named for its result as in fp-ts, because `.void()` would read as the operator.

```ts
import { Either, IO, type Unit } from '@b-jones-rfd/func-help'

type AppError = { code: string }
const nested: Either<AppError, Either<AppError, number>> = Either.right(
  Either.right(1)
)
Either.join(nested) // Right(1)

type Change = { id: number }
const change: Change = { id: 7 }
const lastChange = Either.right<AppError, string>('applied').as<
  Change | undefined
>(change) // Either<AppError, Change | undefined>

const lines: string[] = []
const log = (msg: string): IO<Unit> => IO.from(() => lines.push(msg)).asUnit()
```

A failure passes through `as` and `asUnit` as the same value, and none of them calls your code, so where a throw surfaces is the same as for `map` and `bind`. [`examples/helpers.ts`](examples/helpers.ts) runs each of these, with `IO.fromExcept` and `AsyncIO.failed`.

### State

`State<S, A>` is a computation that reads and updates a state of type `S` and produces an `A`. `State.get` reads the state, `State.put` replaces it, `State.modify` transforms it and `State.gets` projects a value from it. Nothing runs until you give it a starting state: `run(initial)` returns the pair `[result, finalState]`, `eval(initial)` the result only and `exec(initial)` the final state only.

```ts
import { State } from '@b-jones-rfd/func-help'

const increment = State.modify<number>((n) => n + 1)
const describeCount = State.gets<number, string>((n) => `count is ${n}`)

const program: State<number, string> = increment
  .bind(() => increment)
  .bind(() => describeCount)

program.run(0) // ['count is 2', 2]
program.eval(0) // 'count is 2'
program.exec(10) // 12
```

`State.of` (Haskell's `pure`) lifts a value without touching the state. Where a plain function is expected, pass `(s) => program.run(s)`.

**Where a throw surfaces:** a throw in a function you pass to `map`, `bind`, `modify` or `gets` is thrown from `run()`, `eval()` or `exec()`, not from the call that built the `State`.

### Reader

`Reader<R, A>` is a computation that needs an environment `R`: configuration or services (a base URL, a logger, a client) supplied once, at `run(env)`, instead of passed through every function. `Reader.ask<Env>()` reads the whole environment, `Reader.asks(f)` reads something derived from it, `Reader.of(value)` ignores it, and `local(f)` runs one reader in a modified environment. Nothing runs until `run(env)`, and every `run` runs the chain again with the environment it is given, so the same program runs against a test environment and a real one.

```ts
import { Reader } from '@b-jones-rfd/func-help'

type Env = { baseUrl: string; log: (msg: string) => void }

const url = (path: string) => Reader.asks((env: Env) => `${env.baseUrl}${path}`)

const program = Reader.do(function* () {
  const u = yield* url('/users')
  const env = yield* Reader.ask<Env>()
  env.log(`GET ${u}`)
  return u
}) // Reader<Env, string>

program.run({ baseUrl: 'https://api.test', log: console.log })
// logs 'GET https://api.test/users', returns 'https://api.test/users'
```

- **A reader over part of the environment fits where the whole is supplied.** `Reader` is contravariant in `R`, so a `Reader<{ log: Logger }, void>` can be used as a `Reader<Env, void>`, in a `bind` or a `do` block.
- **`Reader.do` takes the most specific environment it yields.** Naming the whole `Env` once, for example with `Reader.ask<Env>()`, types the block. A block that yields only readers over separate parts (`{ log }` and `{ baseUrl }`) needs the environment named: `Reader.do<Env, A>(…)`.
- **`local(f)` changes the environment for one reader only;** a later step in the same chain sees the original. Nested calls apply the outer `f` first. `f` may also take a different outer environment, as Haskell's `withReader` does. To change the environment type, annotate `f`'s parameter or pass the type argument (`local<BaseEnv>(…)`): with neither, `f` takes the reader's own environment.

A per-request environment is the common case: a handler that needs a request id is turned into one that runs with the base environment, with the id added for that request only.

```ts
import { Reader } from '@b-jones-rfd/func-help'

type BaseEnv = { baseUrl: string; log: (msg: string) => void }
type RequestEnv = BaseEnv & { requestId: string }

const handle = Reader.asks((env: RequestEnv) =>
  env.log(`[${env.requestId}] GET ${env.baseUrl}/users`)
)

const forRequest = (requestId: string) =>
  handle.local((env: BaseEnv) => ({ ...env, requestId })) // Reader<BaseEnv, void>

const base: BaseEnv = { baseUrl: 'https://api.test', log: console.log }
forRequest('r-1').run(base) // logs '[r-1] GET https://api.test/users'
```

[`examples/reader.ts`](examples/reader.ts) runs one program against two environments, and a handler once per request.

**Where a throw surfaces:** a throw in a function you pass to `map`, `bind`, `asks` or `local`, or in a `Reader.do` block, is thrown from `run()`, not from the call that built the `Reader`.

### Do

Each type has a `do` that gives you Haskell's `do` notation through a generator function: write `x <- m` as `const x = yield* m`. Each `yield*` binds the value with its real type, with no annotation, and the block returns the concrete type, with no cast. A plain `yield` (without `*`) binds `unknown`, so use `yield*`.

```ts
import { Either, IO } from '@b-jones-rfd/func-help'

const sum = IO.do(function* () {
  const a = yield* IO.of(1) // number
  const b = yield* IO.from(() => 2) // number
  return a + b
}) // IO<number>

sum.run() // 3

const half = (n: number): Either<string, number> =>
  n % 2 === 0 ? Either.right(n / 2) : Either.left(`${n} is odd`)
const positive = (n: number): Either<RangeError, number> =>
  n > 0 ? Either.right(n) : Either.left(new RangeError(`${n} is not positive`))

const checked = Either.do(function* () {
  const a = yield* half(8) // 4
  const b = yield* positive(a) // 4
  return yield* half(b - 5) // Left('-1 is odd'): the block stops here
}) // Either<string | RangeError, number>

checked.getOrElse(() => 0) // 0
```

- `Either.do` and `Except.do` run the block at once, and the first `Left` or failure stops it. `Either.do`'s Left type is the union of the Left types of every `Either` the block yields.
- `IO.do`, `AsyncIO.do`, `State.do` and `Reader.do` build a value that runs nothing until it is run, and each run starts the block afresh. `AsyncIO.do` takes a plain generator function, not an `async` one: each `yield*` waits for the step to resolve.
- `State.do` infers the state type from the States the block yields. `State.of(1)` names no state type, so write `State.of<number, number>(1)` beside States that have one.
- `yield*` works because every instance has a `[Symbol.iterator]` method that yields the instance once. It is there for `yield*`; spreading one gives a one-element array holding the instance.

[`examples/do.ts`](examples/do.ts) is a runnable example.

**Where a throw surfaces:** a throw in the block propagates from the `do` call for `Either` and `Except`, is thrown from `run()` (or `eval()`/`exec()`) for `IO`, `State` and `Reader`, and rejects the promise `run()` returns for `AsyncIO`. When a yielded step fails, the block is abandoned there, so a `catch` or `finally` around the `yield*` does not run. Recover on the step itself: `yield* m.catchError(…)` for `Either` and `Except`, or `yield* m.attempt()` for `IO` and `AsyncIO`, which binds an `Except`.

### Do notation for your own monad

`Do` runs the same blocks for a monad of your own: anything with `map` and `bind`, the `Monad<T>` interface. Pass its `of` to `Do.run(of, block)`, or to `Do.with(of)` to get a runner. `Do` cannot know which monad `of` builds, so the result is typed `Monad<A>`; cast it back to your type.

For typed bindings, give your class the same `[Symbol.iterator]` the package's types have. Without it, use a plain `yield` and annotate the binding, which is typed `any`.

```ts
import { Do } from '@b-jones-rfd/func-help'

class Box<T> {
  readonly value: T
  constructor(value: T) {
    this.value = value
  }
  static of<T>(value: T): Box<T> {
    return new Box(value)
  }
  map<U>(f: (t: T) => U): Box<U> {
    return new Box(f(this.value))
  }
  bind<U>(f: (t: T) => Box<U>): Box<U> {
    return f(this.value)
  }
  // Lets `yield*` bind a Box with its value's type.
  *[Symbol.iterator](): Generator<this, T, unknown> {
    return (yield this) as T
  }
}

const product = Do.run(Box.of, function* () {
  const a = yield* Box.of(2) // number
  const b = yield* Box.of(3) // number
  return a * b
}) as Box<number>

product.value // 6
```

Your monad's `bind` must call its function at most once each time it runs. A generator can't be resumed twice from the same point, so, unlike Haskell's `do`, a block over a list, or any monad that continues more than once, gives wrong results with no error; chain `bind` by hand there.

`Do` calls `bind` inside `bind` for each `yield`. If your `bind` calls its function at once, as `Box`'s does, a block that yields thousands of times overflows the call stack.

**Where a throw surfaces:** a throw in the block surfaces the way your monad surfaces a throw in `bind`.

## API

Full generated reference:
**[b-jones-rfd.github.io/func-help](https://b-jones-rfd.github.io/func-help/)**.

Everything is exported from the root entry. The modules are small, and `sideEffects: false` lets bundlers drop the ones you don't import.

### Either

| Export                | Kind            | Summary                                                                                                                                             |
| --------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Either`              | class           | A `Left<L>` (usually an error) or a `Right<R>` (a success). Haskell's `Either l r`.                                                                 |
| `Either.left`         | static method   | Construct a `Left`. Haskell's `Left`.                                                                                                               |
| `Either.right`        | static method   | Construct a `Right`. Haskell's `Right`.                                                                                                             |
| `Either.of`           | static method   | Lift a value into a `Right`. Haskell's `pure`.                                                                                                      |
| `Either.fromNullable` | static method   | `null` or `undefined` becomes a `Left` from `onNull()`; anything else is a `Right`. Haskell's nearest is `maybeToRight` (either).                   |
| `Either.tryCatch`     | static method   | Run `effect`: its result is a `Right`, a throw is a `Left` (`unknown`, or mapped by `onError`).                                                     |
| `Either.do`           | static method   | A `do` block over `Either`: `yield*` binds each `Right`, and the first `Left` stops it. The Left is the union of the yielded Lefts. Haskell's `do`. |
| `Either.traverse`     | static method   | Apply `f` to each item and collect the Rights; the first Left stops it. Haskell's `traverse`.                                                       |
| `Either.sequence`     | static method   | An array (or tuple) of Eithers as an Either of an array (or tuple); the first Left wins. Haskell's `sequence`.                                      |
| `Either.sequenceAll`  | static method   | An array (or tuple) of Eithers as an Either of an array (or tuple); every Left is collected, in order. Haskell's `sequenceA` over `Validation`.     |
| `Either.join`         | static method   | Flatten an `Either` holding an `Either`; the outer Left wins. Haskell's `join`.                                                                     |
| `isLeft`              | instance method | Type guard: narrows to the `Left` side.                                                                                                             |
| `isRight`             | instance method | Type guard: narrows to the `Right` side.                                                                                                            |
| `map`                 | instance method | Apply `f` to a `Right`; a `Left` passes through. Haskell's `fmap`.                                                                                  |
| `as`                  | instance method | Replace the `Right` value; a `Left` passes through. Haskell's `<$`.                                                                                 |
| `asUnit`              | instance method | Replace the `Right` value with `Unit`. Haskell's `void`.                                                                                            |
| `bind`                | instance method | Chain a step that returns an `Either`; a `Left` short-circuits. Haskell's `>>=`.                                                                    |
| `fold`                | instance method | Collapse to one value with `onLeft` or `onRight`. Haskell's `either`.                                                                               |
| `match`               | instance method | Collapse to one value with handlers `{ left, right }`.                                                                                              |
| `getOrElse`           | instance method | The `Right` value, or `fallback(left)`. Haskell's `fromRight`, with a function: write `() => value` for a constant.                                 |
| `swap`                | instance method | Exchange `Left` and `Right`. Haskell's `swapEither` (either).                                                                                       |
| `tap`                 | instance method | Run a side effect with a `Right`, keeping the `Either`.                                                                                             |
| `mapLeft`             | instance method | Apply `f` to a `Left`; a `Right` passes through. Haskell's `first` (Data.Bifunctor).                                                                |
| `bimap`               | instance method | Apply `onLeft` to a `Left` or `onRight` to a `Right`. Haskell's `bimap`.                                                                            |
| `catchError`          | instance method | Recover from a `Left` with a handler that returns an `Either` of the same `Right` type. Haskell's `catchError`.                                     |
| `[Symbol.iterator]`   | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.                                                                  |

### Except

| Export                | Kind            | Summary                                                                                                                            |
| --------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Except`              | class           | A failure holding an `Error`, or a success holding an `A`. Like mtl's `Except`, with `Error` fixed.                                |
| `Except.failed`       | static method   | Construct a failure. Haskell's `throwError`.                                                                                       |
| `Except.ok`           | static method   | Construct a success. Haskell's `return`.                                                                                           |
| `Except.of`           | static method   | Lift a value into a success. Haskell's `pure`.                                                                                     |
| `Except.fromNullable` | static method   | `null` or `undefined` becomes a failure from `onNull()`; anything else is a success. Haskell's nearest is `maybeToRight` (either). |
| `Except.tryCatch`     | static method   | Run `effect`: its result is a success, a throw is a failure (non-`Error` throws are wrapped, with the original as `cause`).        |
| `Except.fromEither`   | static method   | An `Either<Error, A>` as an `Except`. Haskell's `except`.                                                                          |
| `Except.do`           | static method   | A `do` block over `Except`: `yield*` binds each success, and the first failure stops it. Haskell's `do`.                           |
| `Except.traverse`     | static method   | Apply `f` to each item and collect the values; the first failure stops it. Haskell's `traverse`.                                   |
| `Except.sequence`     | static method   | An array (or tuple) of `Except`s as an `Except` of an array (or tuple). Haskell's `sequence`.                                      |
| `Except.join`         | static method   | Flatten an `Except` holding an `Except`; the outer failure wins. Haskell's `join`.                                                 |
| `isFailed`            | instance method | `true` for a failure. Haskell's `isLeft`.                                                                                          |
| `isOk`                | instance method | `true` for a success. Haskell's `isRight`.                                                                                         |
| `map`                 | instance method | Apply `f` to a success; a failure passes through. Haskell's `fmap`.                                                                |
| `as`                  | instance method | Replace the success value; a failure passes through. Haskell's `<$`.                                                               |
| `asUnit`              | instance method | Replace the success value with `Unit`. Haskell's `void`.                                                                           |
| `bind`                | instance method | Chain a step that returns an `Except`; a failure short-circuits. Haskell's `>>=`.                                                  |
| `fold`                | instance method | Collapse to one value with `onError` or `onSuccess`. Haskell's `either`.                                                           |
| `match`               | instance method | Collapse to one value with handlers `{ failed, ok }`.                                                                              |
| `getOrElse`           | instance method | The success value, or `fallback(error)`. Haskell's `fromRight`, with a function: write `() => value` for a constant.               |
| `tap`                 | instance method | Run a side effect with a success, keeping the `Except`.                                                                            |
| `mapError`            | instance method | Apply `f` (`Error` to `Error`) to a failure; a success passes through. Haskell's `withExcept`.                                     |
| `catchError`          | instance method | Recover from a failure with a handler that returns an `Except` of the same type. Haskell's `catchError`.                           |
| `toEither`            | instance method | This `Except` as an `Either<Error, A>`. Haskell's `runExcept`.                                                                     |
| `[Symbol.iterator]`   | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.                                                 |

### IO

| Export              | Kind            | Summary                                                                                                                 |
| ------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `IO`                | class           | A synchronous side effect, run only by `run()`. Haskell's `IO a`.                                                       |
| `IO.of`             | static method   | Lift a value into `IO`. Haskell's `pure`.                                                                               |
| `IO.from`           | static method   | Wrap a side effect without running it.                                                                                  |
| `IO.failed`         | static method   | An `IO` whose `run()` throws `error`. Haskell's `throwIO`.                                                              |
| `IO.fromExcept`     | static method   | Lift an `Except`; a failure throws its `Error` from `run()`. The inverse of `attempt`. Haskell's `either throwIO pure`. |
| `IO.do`             | static method   | A `do` block as an `IO`: `yield*` binds each result. Runs only on `run()`. Haskell's `do`.                              |
| `IO.traverse`       | static method   | An `IO` that applies `f` to each item and runs the results in order. Haskell's `traverse`.                              |
| `IO.sequence`       | static method   | An `IO` that runs an array (or tuple) of `IO`s in order. Haskell's `sequence`.                                          |
| `IO.join`           | static method   | Flatten an `IO` that produces an `IO`; runs both in order. Haskell's `join`.                                            |
| `run`               | instance method | Run the effect and return its result. Runs the whole chain on every call. Haskell's nearest is `unsafePerformIO`.       |
| `map`               | instance method | Transform the result. Haskell's `fmap`.                                                                                 |
| `as`                | instance method | Replace the result, still running the effect. Haskell's `<$`.                                                           |
| `asUnit`            | instance method | Replace the result with `Unit`, still running the effect. Haskell's `void`.                                             |
| `bind`              | instance method | Chain a step that returns an `IO`. Haskell's `>>=`.                                                                     |
| `tap`               | instance method | Run an extra side effect with the result, keeping the result.                                                           |
| `attempt`           | instance method | An `IO<Except<A>>`: a throw in the chain becomes a failure, and `run()` never throws. Haskell's `try`.                  |
| `[Symbol.iterator]` | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.                                      |

### AsyncIO

| Export                    | Kind            | Summary                                                                                                                          |
| ------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `AsyncIO`                 | class           | An asynchronous side effect, run only by `run()`.                                                                                |
| `AsyncIO.of`              | static method   | Lift a value into `AsyncIO`. Haskell's `pure`.                                                                                   |
| `AsyncIO.from`            | static method   | Wrap a promise-returning effect without running it.                                                                              |
| `AsyncIO.fromIO`          | static method   | Lift an `IO`; it runs each time the `AsyncIO` runs. Haskell's `liftIO`.                                                          |
| `AsyncIO.fromExcept`      | static method   | Lift an `Except`; a failure rejects with its `Error`. Haskell's `liftEither`.                                                    |
| `AsyncIO.failed`          | static method   | An `AsyncIO` whose `run()` rejects with `error`. Haskell's `throwIO`.                                                            |
| `AsyncIO.do`              | static method   | A `do` block as an `AsyncIO`: `yield*` waits for and binds each result. Haskell's `do`.                                          |
| `AsyncIO.traverse`        | static method   | Apply `f` to each item and run the results one after another. Haskell's `traverse`.                                              |
| `AsyncIO.sequence`        | static method   | Run an array (or tuple) of `AsyncIO`s one after another. Haskell's `sequence`.                                                   |
| `AsyncIO.mapConcurrently` | static method   | Apply `f` to each item and run the results at the same time, in input order. Haskell's `mapConcurrently` (async).                |
| `AsyncIO.concurrently`    | static method   | Run an array (or tuple) of `AsyncIO`s at the same time; a typed `Promise.all`. Haskell's `concurrently` (async), for any number. |
| `AsyncIO.join`            | static method   | Flatten an `AsyncIO` that produces an `AsyncIO`; runs both in order. Haskell's `join`.                                           |
| `run`                     | instance method | Run the effect and return a promise of its result. Never throws; every error rejects. Haskell's nearest is `unsafePerformIO`.    |
| `map`                     | instance method | Transform the result once it resolves. Haskell's `fmap`.                                                                         |
| `as`                      | instance method | Replace the result, still running the effect. Haskell's `<$`.                                                                    |
| `asUnit`                  | instance method | Replace the result with `Unit`, still running the effect. Haskell's `void`.                                                      |
| `bind`                    | instance method | Chain a step that returns an `AsyncIO`. Haskell's `>>=`.                                                                         |
| `tap`                     | instance method | Run an extra side effect with the result, keeping the result.                                                                    |
| `attempt`                 | instance method | An `AsyncIO<Except<A>>`: a rejection in the chain becomes a failure, and `run()` never rejects. Haskell's `try`.                 |
| `[Symbol.iterator]`       | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.                                               |

### State

| Export              | Kind            | Summary                                                                                        |
| ------------------- | --------------- | ---------------------------------------------------------------------------------------------- |
| `State`             | class           | A computation over a state `S` that produces an `A`. Haskell's `State s a`.                    |
| `State.of`          | static method   | Lift a value, leaving the state unchanged. Haskell's `pure`.                                   |
| `State.get`         | static method   | Produce the current state.                                                                     |
| `State.put`         | static method   | Replace the state.                                                                             |
| `State.modify`      | static method   | Transform the state with `f`.                                                                  |
| `State.gets`        | static method   | Produce a value projected from the state with `f`.                                             |
| `State.do`          | static method   | A `do` block as a `State`: `yield*` binds each value, threading the state. Haskell's `do`.     |
| `State.join`        | static method   | Flatten a `State` that produces a `State`, threading the state through both. Haskell's `join`. |
| `map`               | instance method | Transform the result. Haskell's `fmap`.                                                        |
| `as`                | instance method | Replace the result, keeping the state change. Haskell's `<$`.                                  |
| `asUnit`            | instance method | Replace the result with `Unit`, keeping the state change. Haskell's `void`.                    |
| `bind`              | instance method | Chain a step that returns a `State`. Haskell's `>>=`.                                          |
| `run`               | instance method | Run from `initial`, returning `[result, finalState]`. Haskell's `runState`.                    |
| `eval`              | instance method | Run from `initial`, returning the result only. Haskell's `evalState`.                          |
| `exec`              | instance method | Run from `initial`, returning the final state only. Haskell's `execState`.                     |
| `[Symbol.iterator]` | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.             |

### Reader

| Export              | Kind            | Summary                                                                                                            |
| ------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Reader`            | class           | A computation that reads an environment `R`, supplied at `run(env)`; contravariant in `R`. Haskell's `Reader r a`. |
| `Reader.of`         | static method   | Lift a value, ignoring the environment. Haskell's `pure`.                                                          |
| `Reader.ask`        | static method   | Read the whole environment. Haskell's `ask`.                                                                       |
| `Reader.asks`       | static method   | Read a value derived from the environment with `f`. Haskell's `asks`.                                              |
| `Reader.do`         | static method   | A `do` block as a `Reader`; the environment is the most specific one yielded. Haskell's `do`.                      |
| `Reader.join`       | static method   | Flatten a `Reader` that produces a `Reader`; both read the same environment. Haskell's `join`.                     |
| `map`               | instance method | Transform the result. Haskell's `fmap`.                                                                            |
| `as`                | instance method | Replace the result. Haskell's `<$`.                                                                                |
| `asUnit`            | instance method | Replace the result with `Unit`. Haskell's `void`.                                                                  |
| `bind`              | instance method | Chain a step that returns a `Reader`; it gets the same environment. Haskell's `>>=`.                               |
| `local`             | instance method | Run this reader with `f(env)`; later steps see the original. Haskell's `local` (and `withReader`), as a method.    |
| `run`               | instance method | Run with an environment and return the result. Haskell's `runReader`.                                              |
| `[Symbol.iterator]` | instance method | Lets `yield*` bind it in a `do` block. Not meant for spreading: `[...x]` is `[x]`.                                 |

### Do

| Export    | Kind          | Summary                                                                                                                     |
| --------- | ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Do`      | class         | `do` notation for a monad of your own, given by its `of`. The package's types have their own `do`.                          |
| `Do.run`  | static method | Run one block over `of`; `yield*` on an iterable monad gives typed bindings. The result is `Monad<A>`; the caller casts it. |
| `Do.with` | static method | Fix `of`, returning a runner that takes the block. The result is `Monad<A>`, as `Do.run`.                                   |

### Types

| Export            | Kind      | Summary                                                                          |
| ----------------- | --------- | -------------------------------------------------------------------------------- |
| `Monad<T>`        | interface | Anything with `map` and `bind`; what `Do` builds on. Haskell's `fmap` and `>>=`. |
| `Effect<A>`       | type      | A synchronous effect: `() => A`.                                                 |
| `AsyncEffect<A>`  | type      | An asynchronous effect: `() => Promise<A>`.                                      |
| `StatePair<S, A>` | type      | The pair a state computation produces: `[result, state]`, result first.          |
| `Unit`            | type      | `void`: the result of an effect run only for what it does. Haskell's `()`.       |

## Migrating to 1.0

From 0.9.0 there is nothing to change: 1.0 adds and removes nothing. It marks the API as stable. From 1.0, releases follow SemVer strictly, and anything removed or changed is first deprecated in a minor release that names the major removing it.

From an earlier version, make the changes listed under each release newer than yours.

**0.9.0**

- **`IO.sequence`, `AsyncIO.sequence` and `AsyncIO.concurrently` type an inline `failed` as `never`, not `any`.** In `IO.sequence([IO.of(1), IO.failed(error)])` the second value was `any`, so code using it was not checked. If that code no longer compiles, name the type: `IO.failed<string>(error)`. Three related cases change too:
  - **An inline `AsyncIO.from` whose promise has no type** was `any`. It is now `never` if the promise always rejects, and `unknown` for `new Promise(…)`. Write `new Promise<string>(…)`.
  - **A list typed `any`** now gives an array of `never`, as `Except.sequence` does. Give the list a type.
  - **A generic function of your own that passes a tuple on:** `items: T`, with `T extends readonly IO<any>[]`, may still compile but give an array of `any`, and `items: { [K in keyof T]: IO<T[K]> }` no longer compiles. Pass `items as unknown as readonly IO<unknown>[]` and cast the result, for the second form `as IO<{ -readonly [K in keyof T]: T[K] }>`, or take `readonly IO<A>[]` if you don't need a tuple.

**0.8.0**

- **`Either.right` and `Either.tryCatch` take the Left type first**, as `Either<L, R>` does. Swap the type arguments wherever you name them: `Either.right<number, string>(1)` is now `Either.right<string, number>(1)`, and `Either.tryCatch<number, Error>(effect, onError)` is now `Either.tryCatch<Error, number>(effect, onError)`. Check every such call yourself: one whose two types both accept the value still compiles in the old order, possibly with the wrong type. `Either.right` needs both types or neither. Calls that name no types, and `Either.tryCatch` without `onError`, are unchanged.
- **`match` has one shape on `Either` and `Except`:** `match<B, C = B>`, where `B` is what the first handler returns and `C` what the second does, and the result is `B | C`. If you named the handlers object's type on `Either#match`, name the result instead, as in `match<string>(…)`, or leave it out. On `Except#match`, handlers that return different types now give their union where one wider type was inferred before; annotate the result or name the type if you relied on that.
- **`Except#isError` is now `isFailed`.** Rename the call.
- **`State#toFunction` is removed.** Write `(s) => state.run(s)`.

**0.7.0**

- **`IO.fromPromise` is removed.** Use `AsyncIO.from(thunk)` for async work, or `IO.from(thunk)` if you really want an `IO<Promise<A>>`.
- **`StateT` is removed.** Copy [`src/monads/StateT.ts`](https://github.com/B-Jones-RFD/func-help/blob/v0.6.4/src/monads/StateT.ts) from 0.6.4 into your app, changing its `../types.js` and `../utils/Do.js` imports to `@b-jones-rfd/func-help`, or use `State` for the pure part and the wrapped monad for the effect. A typed `StateT` is planned for a later minor release.

**0.6.0**

- **`flatMap` is now `bind`** on every type. Rename each call; it behaves the same. If you pass a monad of your own to `Do`, or to a `StateT` you copy (see 0.7.0), rename its `flatMap` method to `bind` too.
- **`State.return` is removed.** Use `State.of`.

**0.5.0**

- **`Either.tryCatch` without `onError` has an `unknown` Left.** A call that names the error type without converting it, such as `Either.tryCatch<number, MyError>(fn)`, no longer compiles. Pass `onError` to convert the thrown value, and put the Left type first, as 0.8.0 requires: `Either.tryCatch<MyError, number>(fn, onError)`.
- **`Except#match` takes a handlers object.** Change `except.match(onError, onOk)` to `except.match({ failed: onError, ok: onOk })`, or use `except.fold(onError, onOk)`.

Some changes in 0.5.0, 0.6.0, 0.6.2, 0.7.1, 0.7.2 and 0.9.0 also affect edge cases, and 0.4.0 made the package ESM only and requires Node 22.12. The [CHANGELOG](CHANGELOG.md) describes each.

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
