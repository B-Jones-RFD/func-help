/**
 * The `IO` monad: synchronous side effects held as values and performed only
 * when `run()` is called, for callers who want to compose effects first.
 *
 * @module
 */

import type { Monad } from '../types.js'
import { Do } from '../utils/Do.js'
import { Except } from './Except.js'
import type { ValueOf } from '../utils/typeOf.js'

/**
 * A synchronous side effect that has not run yet.
 *
 * Building and composing an `IO` performs nothing, so effects stay
 * referentially transparent until `.run()` is invoked, once, at the edge of
 * the program.
 *
 * A throw in an effect or a caller-supplied function is thrown from `run()`,
 * not from the call that built the IO.
 *
 * @typeParam A - The value the effect produces.
 * @category IO
 * @example
 * import { IO } from '@b-jones-rfd/func-help'
 *
 * const lines: string[] = []
 * const now: IO<Date> = IO.from(() => new Date())
 * const putStrLn = (msg: string): IO<void> =>
 *   IO.from(() => {
 *     lines.push(msg)
 *   })
 *
 * const showTime: IO<void> = now
 *   .map((date) => date.toISOString())
 *   .bind(putStrLn)
 *
 * showTime.run() // lines now holds the ISO timestamp
 */
export class IO<A> implements Monad<A> {
  private constructor(private readonly effect: () => A) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a plain value into `IO` without any side effect.
   *
   * This is Haskell's `pure` (or `return`), named `of` after the JavaScript
   * convention set by `Array.of`.
   *
   * @typeParam A - The value's type.
   * @param value - The value the IO produces when run.
   * @returns An `IO` that produces `value`.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const three: number = IO.of(3).run() // 3
   */
  static of<A>(value: A): IO<A> {
    return new IO(() => value)
  }

  /**
   * Wrap a side effect in `IO` without running it.
   *
   * If `effect` throws, the error is thrown from `run()`.
   *
   * @typeParam A - The value the effect produces.
   * @param effect - The side effect to defer.
   * @returns An `IO` that calls `effect` each time it is run.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const now: IO<number> = IO.from(() => Date.now())
   * const ms: number = now.run()
   */
  static from<A>(effect: () => A): IO<A> {
    return new IO(effect)
  }

  /**
   * Lift a Promise-returning effect into `IO<Promise<A>>` so it can be
   * composed with other IO actions before being awaited.
   *
   * If `promiseThunk` throws, the error is thrown from `run()`; if its promise
   * rejects, the promise `run()` returns rejects.
   *
   * Haskell has no direct counterpart: its `IO` covers asynchronous effects
   * itself, while here the promise is kept as the value so `run()` stays
   * synchronous.
   *
   * @typeParam A - The value the promise resolves to.
   * @param promiseThunk - The effect that starts the asynchronous work.
   * @returns An `IO` that calls `promiseThunk` each time it is run and
   *   produces its promise.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const answer: IO<Promise<number>> = IO.fromPromise(() =>
   *   Promise.resolve(42)
   * )
   * const pending: Promise<number> = answer.run()
   */
  static fromPromise<A>(promiseThunk: () => Promise<A>): IO<Promise<A>> {
    return new IO(promiseThunk)
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Perform the side effect and return its result.
   *
   * Haskell has no safe equivalent: its runtime runs `main`, and the nearest
   * function is `unsafePerformIO`, so call `run()` only at the program's edge.
   *
   * @returns The value the effect produces.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const value: string = IO.of('hello').run() // 'hello'
   */
  run(): A {
    return this.effect()
  }

  /**
   * Transform the value the effect produces, without running it.
   *
   * If `f` throws, the error is thrown from `run()`.
   *
   * This is Haskell's `fmap`, named `map` after `Array.prototype.map`.
   *
   * @typeParam B - The new value type.
   * @param f - The function to apply to the produced value.
   * @returns An `IO` that produces `f` of this IO's value.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const doubled: number = IO.of(21)
   *   .map((n) => n * 2)
   *   .run() // 42
   */
  map<B>(f: (a: A) => B): IO<B> {
    return new IO(() => f(this.effect()))
  }

  /**
   * Sequence a further effect that depends on this IO's value.
   *
   * If `f` throws, the error is thrown from `run()`.
   *
   * This is Haskell's `>>=`.
   *
   * @typeParam B - The value type of the next effect.
   * @param f - The function that builds the next effect from the value.
   * @returns An `IO` that runs this effect, then the one `f` returns.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const total: number = IO.of(2)
   *   .bind((n) => IO.from(() => n + 1))
   *   .run() // 3
   */
  bind<B>(f: (a: A) => IO<B>): IO<B> {
    return new IO(() => f(this.effect()).run())
  }

  /**
   * Perform an additional side effect with the current value, keeping the
   * original result.
   *
   * If `sideEffect` throws, the error is thrown from `run()`.
   *
   * Haskell has no direct counterpart; the nearest is
   * `io >>= \a -> f a >> pure a`.
   *
   * @param sideEffect - The effect to perform with the value; its return is
   *   ignored.
   * @returns An `IO` that produces this IO's value after `sideEffect` runs.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const seen: number[] = []
   * const n: number = IO.of(7)
   *   .tap((x) => {
   *     seen.push(x)
   *   })
   *   .run() // 7, and seen is [7]
   */
  tap(sideEffect: (a: A) => void): IO<A> {
    return new IO(() => {
      const val = this.effect()
      sideEffect(val)
      return val
    })
  }

  /**
   * Capture a throw as data: an `IO` that runs this one and produces an
   * `Except`, ok holding the value or failed holding what was thrown.
   *
   * A throw anywhere in the chain built before `attempt` (the effect, a `map`
   * or `tap` function, a `bind` step) becomes a failed `Except`, so `run()` of
   * the result never throws. A non-Error throw is wrapped as
   * `Except.tryCatch` wraps it, with the original as `cause`. A function
   * chained after `attempt` throws from `run()` as usual. A promise the IO
   * produces is not awaited, so `attempt` does not capture a rejection from
   * `IO.fromPromise`; use `AsyncIO#attempt` for that.
   *
   * This is Haskell's `try` (Control.Exception), renamed because `try` reads as
   * the statement.
   *
   * @returns An `IO` that produces ok holding this IO's value, or failed
   *   holding the error it threw.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const readConfig = IO.from((): string => {
   *   throw new Error('no config file')
   * })
   *
   * const message: string = readConfig
   *   .attempt()
   *   .run()
   *   .fold(
   *     (e) => `failed: ${e.message}`,
   *     (text) => text
   *   ) // 'failed: no config file'
   */
  attempt(): IO<Except<A>> {
    return new IO(() => Except.tryCatch(() => this.run()))
  }

  /* -----------------------------------------------------------------------
   * Many values
   * -------------------------------------------------------------------- */

  /**
   * An `IO` that applies `f` to each item in order, runs the `IO` it returns,
   * and produces the results as one array. An empty array gives `[]`.
   *
   * Nothing runs, and `f` is not called, until `run()`; every `run()` runs
   * every item again, in order. The array is copied when the `IO` is built,
   * so changing it afterwards doesn't change what `run()` does. A throw from
   * `f` or from an item is thrown from `run()`, and the items after it don't
   * run.
   *
   * This is Haskell's `traverse` (also `mapM`). Like `Array#map`, `f` also
   * gets the item's index.
   *
   * @typeParam T - The item type.
   * @typeParam A - The value type of the `IO` `f` returns.
   * @param items - The items, in order.
   * @param f - Turns one item into an `IO`, given the item and its index.
   * @returns An `IO` that produces every result in input order.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const read = (key: string): IO<string> => IO.from(() => `value of ${key}`)
   *
   * IO.traverse(['host', 'port'], read).run()
   * // ['value of host', 'value of port']
   */
  static traverse<T, A>(
    items: readonly T[],
    f: (item: T, index: number) => IO<A>
  ): IO<A[]> {
    const copy = Array.from(items)
    return new IO(() => {
      const values: A[] = []
      for (let i = 0; i < copy.length; i++) {
        values.push(f(copy[i] as T, i).run())
      }
      return values
    })
  }

  /**
   * Turn an array of `IO`s into one `IO` that runs them in order and produces
   * their results as an array. An empty array gives `[]`.
   *
   * Nothing runs until `run()`, and every `run()` runs every item again, in
   * order. The array is copied when the `IO` is built. A throw from an item is
   * thrown from `run()`, and the items after it don't run.
   *
   * This is Haskell's `sequence` (Data.Traversable). A tuple gives a tuple:
   * `[IO<number>, IO<string>]` gives `IO<[number, string]>`, with no
   * `as const`. An array gives an array.
   *
   * @typeParam T - The array or tuple of `IO`s.
   * @param items - The `IO`s, in order.
   * @returns An `IO` that produces the results in input order (a tuple for a
   *   tuple).
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const both = IO.sequence([IO.of('localhost'), IO.from(() => 8080)])
   * both.run() // ['localhost', 8080], typed [string, number]
   */
  static sequence<const T extends readonly IO<any>[]>(
    items: T
  ): IO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    return IO.traverse(items, (m) => m) as unknown as IO<{
      -readonly [K in keyof T]: ValueOf<T[K]>
    }>
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Build an `IO` from a `do` block: Haskell's `do` notation, with `x <- m`
   * written `const x = yield* m`.
   *
   * Each `yield* m` binds the value `m` produces, typed with no annotation.
   * Nothing in the block runs until `run()` is called, and every `run()` starts
   * the block afresh. A throw in the block is thrown from `run()`. A plain
   * `yield` (without `*`) binds `unknown`; use `yield*`.
   *
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s IOs and returns the
   *   result.
   * @returns An `IO` that runs the block and produces what it returns.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const sum = IO.do(function* () {
   *   const a = yield* IO.of(1) // number
   *   const b = yield* IO.from(() => 2) // number
   *   return a + b
   * }) // IO<number>
   *
   * sum.run() // 3
   */
  static do<A>(block: () => Generator<IO<unknown>, A, unknown>): IO<A> {
    return Do.run(IO.of, block) as IO<A>
  }

  /**
   * Let `yield*` bind this IO inside a `do` block: yields this IO and returns
   * the value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...io]` is a one-element
   * array holding this IO itself, and does not run it.
   *
   * @returns A generator that yields this IO once.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * IO.do(function* () {
   *   const n = yield* IO.of(2) // calls this method
   *   return n * 2
   * }).run() // 4
   */
  *[Symbol.iterator](): Generator<this, A, unknown> {
    return (yield this) as A
  }
}
