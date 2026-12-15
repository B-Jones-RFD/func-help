/**
 * Haskell's Reader monad (mtl's `Control.Monad.Reader`): computations that
 * read from a shared environment supplied once, at `run(env)`. For callers who
 * want to pass configuration or services (a logger, a client, settings)
 * through a chain without threading an argument through every function.
 *
 * @module
 */

import type { Monad, Unit } from '../types.js'
import { Do } from '../utils/Do.js'

// The kinds of step a Reader is built from. `run` walks them in a loop, so a
// chain of any depth runs without one stack frame per step. Every kind from
// LOCAL up holds its source Reader in `a`, which is how the loop finds the
// first step of a chain.
/** `a` is the value. */
const PURE = 0
/** No operands: the value is the environment. */
const ASK = 1
/** `a` is the function from the environment to the value. */
const ASKS = 2
/**
 * Never built by a caller: a frame `run` saves on entering a `local` scope.
 * `a` is the environment to put back when the scope ends.
 */
const RESTORE = 3
/** `a` is the source Reader, `b` the function that gives its environment. */
const LOCAL = 4
/** `a` is the source Reader, `b` the function applied to its value. */
const MAP = 5
/** `a` is the source Reader, `b` the function that gives the next Reader. */
const BIND = 6

/**
 * A computation that needs an environment of type `R` and yields a value of
 * type `A`.
 *
 * Nothing runs until `run(env)` is called, and each `run` runs the whole
 * computation again with the environment it is given, so a Reader can be
 * built once and run against many environments (a test one and a real one).
 *
 * `R` is contravariant: a Reader that needs only part of an environment fits
 * where the whole is supplied, so a `Reader<{ log: Logger }, void>` can be
 * used as a `Reader<Env, void>` when `Env` has a `log`.
 *
 * A throw in a caller-supplied function is thrown from `run()`, not from the
 * call that built the Reader.
 *
 * @typeParam R - The environment the computation reads; contravariant.
 * @typeParam A - The value the computation yields.
 * @category Reader
 * @example
 * import { Reader } from '@b-jones-rfd/func-help'
 *
 * type Env = { baseUrl: string }
 *
 * const url = (path: string) =>
 *   Reader.asks((env: Env) => `${env.baseUrl}${path}`)
 *
 * url('/users').run({ baseUrl: 'https://api.test' })
 * // 'https://api.test/users'
 */
export class Reader<in R, out A> implements Monad<A> {
  private constructor(
    private readonly tag: number,
    private readonly a?: unknown,
    private readonly b?: unknown
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a value into Reader, ignoring the environment.
   *
   * Haskell's `pure` for `Reader r`.
   *
   * @typeParam R - The environment type.
   * @typeParam A - The value type.
   * @param value - The value the computation yields.
   * @returns A Reader that yields `value` for any environment.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * Reader.of<{ debug: boolean }, number>(3).run({ debug: true }) // 3
   */
  static of<R, A>(value: A): Reader<R, A> {
    return new Reader<R, A>(PURE, value)
  }

  /**
   * Read the whole environment.
   *
   * Haskell's `ask`. Name the environment type, as nothing else can infer it.
   *
   * @typeParam R - The environment type.
   * @returns A Reader that yields the environment it is run with.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * type Env = { baseUrl: string }
   *
   * Reader.ask<Env>().run({ baseUrl: 'https://api.test' })
   * // { baseUrl: 'https://api.test' }
   */
  static ask<R>(): Reader<R, R> {
    return new Reader<R, R>(ASK)
  }

  /**
   * Read a value derived from the environment.
   *
   * Haskell's `asks`. `f` runs on each `run(env)`, not when the Reader is
   * built; if `f` throws, the error is thrown from `run()`.
   *
   * @typeParam R - The environment type.
   * @typeParam A - The derived value type.
   * @param f - Derives the value from the environment.
   * @returns A Reader that yields `f(env)`.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * const baseUrl = Reader.asks((env: { baseUrl: string }) => env.baseUrl)
   * baseUrl.run({ baseUrl: 'https://api.test' }) // 'https://api.test'
   */
  static asks<R, A>(f: (env: R) => A): Reader<R, A> {
    return new Reader<R, A>(ASKS, f)
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Transform the value the computation yields; the environment is untouched.
   *
   * Haskell's `fmap`.
   * If `f` throws, the error is thrown from `run()`.
   *
   * @typeParam B - The new value type.
   * @param f - The function to apply to the value.
   * @returns A Reader that yields `f(value)` with the same environment.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * Reader.asks((env: { retries: number }) => env.retries)
   *   .map((n) => n * 2)
   *   .run({ retries: 3 }) // 6
   */
  map<B>(f: (a: A) => B): Reader<R, B> {
    return new Reader<R, B>(MAP, this, f)
  }

  /**
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * This Reader still runs with the environment given to `run`. A throw
   * from it is thrown from `run()`.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns A Reader that runs this one and yields `value`.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * const debug = Reader.asks((env: { debug: boolean }) => env.debug)
   * debug.as('ready').run({ debug: true }) // 'ready'
   */
  as<B>(value: B): Reader<R, B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * This Reader still runs with the environment given to `run`. A throw
   * from it is thrown from `run()`.
   *
   * @returns A Reader that runs this one and yields `undefined`.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * const debug = Reader.asks((env: { debug: boolean }) => env.debug)
   * debug.asUnit().run({ debug: true }) // undefined
   */
  asUnit(): Reader<R, Unit> {
    return this.map((): Unit => undefined)
  }

  /**
   * Sequence a step that depends on this step's value; the next Reader gets
   * the same environment.
   *
   * Haskell's `>>=`.
   * If `f` throws, the error is thrown from `run()`.
   *
   * @typeParam B - The next step's value type.
   * @param f - The next step, given this step's value.
   * @returns A Reader that runs this step, then the Reader `f` returns, both
   *   with the environment given to `run`.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * type Env = { baseUrl: string; version: string }
   *
   * const url = Reader.asks((env: Env) => env.baseUrl).bind((base) =>
   *   Reader.asks((env: Env) => `${base}/${env.version}`)
   * )
   * url.run({ baseUrl: 'https://api.test', version: 'v2' })
   * // 'https://api.test/v2'
   */
  bind<B>(f: (a: A) => Reader<R, B>): Reader<R, B> {
    return new Reader<R, B>(BIND, this, f)
  }

  /**
   * Flatten a `Reader` that produces a `Reader` into one: both layers read
   * the environment given to `run`.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like the
   * other monads' `sequence`, because a method can't require its value to be
   * a `Reader` itself without a `this` parameter. `Reader.join(m)` is the
   * same as `m.bind((inner) => inner)`.
   *
   * The inner Reader is a later step, so a `local` on the outer one doesn't
   * reach it, as with `bind`. A throw from either layer is thrown from
   * `run()`.
   *
   * @typeParam R - The environment both layers read.
   * @typeParam A - The inner value type.
   * @param nested - The `Reader` that produces a `Reader`.
   * @returns A `Reader` that runs both layers with the same environment.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * type Env = { host: string; port: number }
   * const nested = Reader.asks((env: Env) =>
   *   Reader.asks((e: Env) => `${env.host}:${e.port}`)
   * )
   * Reader.join(nested).run({ host: 'localhost', port: 80 }) // 'localhost:80'
   */
  static join<R, A>(nested: Reader<R, Reader<R, A>>): Reader<R, A> {
    return nested.bind((inner) => inner)
  }

  /* -----------------------------------------------------------------------
   * Environment
   * -------------------------------------------------------------------- */

  /**
   * Run this Reader in a modified environment: it sees `f(env)` in place of
   * the environment it is run with. Only this Reader sees the change; a later
   * step in the same chain sees the original environment.
   *
   * Haskell's `local`, as a method: Haskell's `local f m` is `m.local(f)`.
   * Nested calls apply the outer function first: `m.local(f).local(g)` runs
   * `m` with `f(g(env))`. `f` runs on each `run(env)`; if it throws, the
   * error is thrown from `run()`.
   *
   * `f` may also take a different outer environment (`R2`, which defaults to
   * `R`), as Haskell's `withReader` does. Its type is what keeps `R`
   * contravariant: a `local` typed `(env: R) => R` would make `R` invariant.
   *
   * @typeParam R2 - The environment the result is run with; defaults to `R`.
   * @param f - Builds the environment this Reader sees from the one it is
   *   run with.
   * @returns A Reader that runs this one with `f(env)`.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * type Env = { baseUrl: string; retries: number }
   *
   * const retries = Reader.asks((env: Env) => env.retries)
   * const patient = retries.local((env) => ({ ...env, retries: env.retries * 2 }))
   *
   * patient.run({ baseUrl: 'https://api.test', retries: 3 }) // 6
   */
  local<R2 = R>(f: (env: R2) => R): Reader<R2, A> {
    return new Reader<R2, A>(LOCAL, this, f)
  }

  /* -----------------------------------------------------------------------
   * Execution
   * -------------------------------------------------------------------- */

  /**
   * Run the computation with an environment and return its value.
   *
   * Haskell's `runReader`. Every call runs the whole computation again with
   * the environment given. A throw in any caller-supplied function in the
   * chain is thrown from here.
   *
   * @param env - The environment to run with.
   * @returns The value the computation yields.
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of a `Reader`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * const greeting = Reader.asks((env: { name: string }) => `Hello, ${env.name}`)
   *
   * greeting.run({ name: 'Ada' }) // 'Hello, Ada'
   * greeting.run({ name: 'Grace' }) // 'Hello, Grace'
   */
  run(env: R): A {
    // A Reader of any environment fits Reader<never, …>, so the loop holds
    // every step as one.
    const continuations: Reader<never, unknown>[] = []
    let current: Reader<never, unknown> = this
    let environment: unknown = env
    for (;;) {
      // Descend to the first step, saving each step that follows it. Entering
      // a local scope saves the environment to restore when the scope ends.
      for (;;) {
        if (current.tag === LOCAL) {
          continuations.push(new Reader<never, unknown>(RESTORE, environment))
          environment = (current.b as (e: unknown) => unknown)(environment)
        } else if (current.tag >= MAP) {
          continuations.push(current)
        } else {
          break
        }
        current = current.a as Reader<never, unknown>
      }
      let value: unknown =
        current.tag === PURE
          ? current.a
          : current.tag === ASK
            ? environment
            : (current.a as (e: unknown) => unknown)(environment)
      // Apply the saved steps until a bind gives a new Reader to descend into.
      for (;;) {
        const step = continuations.pop()
        if (step === undefined) return value as A
        if (step.tag === RESTORE) {
          environment = step.a
        } else if (step.tag === MAP) {
          value = (step.b as (a: unknown) => unknown)(value)
        } else {
          const next = (step.b as (a: unknown) => unknown)(value)
          if (!(next instanceof Reader)) {
            throw new TypeError('Reader#bind: f must return a Reader')
          }
          current = next
          break
        }
      }
    }
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Build a `Reader` from a `do` block: Haskell's `do` notation, with
   * `x <- m` written `const x = yield* m`.
   *
   * Each `yield* m` runs `m` with the environment given to `run` and binds its
   * value, typed with no annotation. The block's environment is the most
   * specific one it yields: a Reader over part of the environment fits beside
   * one over the whole, so naming the full `Env` once (for example with
   * `Reader.ask<Env>()`) types the whole block. A block that yields only
   * Readers over separate parts, with nothing naming the whole, needs the
   * environment named: `Reader.do<Env, A>(…)`.
   *
   * Nothing in the block runs until `run(env)`, and every run starts the block
   * afresh. A throw in the block is thrown from `run()`. A plain `yield`
   * (without `*`) binds `unknown`; use `yield*`.
   *
   * When a yielded step throws, the block is abandoned there: a `catch` or
   * `finally` around the `yield*` does not run. The error is thrown from
   * `run()`.
   *
   * @typeParam R - The environment; inferred from the yielded Readers.
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s Readers and returns the
   *   result.
   * @returns A Reader that runs the block and yields what it returns.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * type Env = { baseUrl: string; log: (msg: string) => void }
   *
   * const url = (path: string) =>
   *   Reader.asks((env: Env) => `${env.baseUrl}${path}`)
   *
   * const program = Reader.do(function* () {
   *   const u = yield* url('/users') // string
   *   const env = yield* Reader.ask<Env>() // Env
   *   env.log(`GET ${u}`)
   *   return u
   * }) // Reader<Env, string>
   *
   * program.run({ baseUrl: 'https://api.test', log: console.log })
   * // logs 'GET https://api.test/users', returns 'https://api.test/users'
   */
  static do<R, A>(
    block: () => Generator<Reader<R, unknown>, A, unknown>
  ): Reader<R, A> {
    return Do.run(Reader.of, block) as Reader<R, A>
  }

  /**
   * Let `yield*` bind this Reader inside a `do` block: yields this Reader and
   * returns the value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...reader]` is a one-element
   * array holding this Reader itself, and does not run it.
   *
   * @returns A generator that yields this Reader once.
   * @example
   * import { Reader } from '@b-jones-rfd/func-help'
   *
   * Reader.do(function* () {
   *   const n = yield* Reader.ask<number>() // calls this method
   *   return n * 2
   * }).run(3) // 6
   */
  *[Symbol.iterator](): Generator<this, A, unknown> {
    return (yield this) as A
  }
}
