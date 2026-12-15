/**
 * The `IO` monad: synchronous side effects held as values and performed only
 * when `run()` is called, for callers who want to compose effects first.
 *
 * @module
 */

import type { Monad, Unit } from '../types.js'
import { Do } from '../utils/Do.js'
import { Except } from './Except.js'
import { toError } from '../utils/toError.js'
import type { IOs, ValueOf } from '../utils/typeOf.js'

// The kinds of step an IO is built from. `run` walks them in a loop, so a
// chain of any depth runs without one stack frame per step. Every kind from
// MAP up holds its source IO in `a`, which is how the loop finds the first
// step of a chain.
/** `a` is the value. */
const PURE = 0
/** `a` is the effect. */
const SYNC = 1
/** `a` is the source IO, `b` the function applied to its value. */
const MAP = 2
/** `a` is the source IO, `b` the function that gives the next IO. */
const BIND = 3
/** `a` is the source IO, whose throws this step captures. */
const ATTEMPT = 4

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
  private constructor(
    private readonly tag: number,
    private readonly a: unknown,
    private readonly b?: unknown
  ) {}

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
    return new IO<A>(PURE, value)
  }

  /**
   * Wrap a side effect in `IO` without running it.
   *
   * If `effect` throws, the error is thrown from `run()`.
   *
   * Haskell has no counterpart, because its side effects are `IO` values
   * already. A JavaScript effect has to be wrapped in a function to keep it
   * from running.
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
    return new IO<A>(SYNC, effect)
  }

  /**
   * An `IO` whose `run()` throws `error` itself. Building it throws nothing.
   *
   * This is Haskell's `throwIO` (Control.Exception), named `failed` to match
   * `Except.failed`; Haskell's `fail` is MonadFail with a string message, so
   * that name would mislead. `A` defaults to `never` so the result is
   * assignable to any `IO<A>`.
   *
   * Where a throw surfaces: `run()` throws `error`, on every run; `attempt`
   * turns it into a failed `Except` holding `error`.
   *
   * @typeParam A - The value type the result is used as.
   * @param error - The error `run()` throws.
   * @returns An `IO` that throws `error` each time it is run.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const missing: IO<number> = IO.failed(new Error('missing'))
   * missing.attempt().run().isFailed() // true
   */
  static failed<A = never>(error: Error): IO<A> {
    return new IO<A>(SYNC, () => {
      throw error
    })
  }

  /**
   * Lift an `Except` into `IO`: ok gives the value from `run()`, and a
   * failure throws its `Error` itself from `run()`.
   *
   * It is the inverse of `attempt`: `IO.fromExcept(x).attempt().run()` gives
   * back an `Except` like `x`, holding the same `Error`. `AsyncIO.fromExcept`
   * is its async twin.
   *
   * This is Haskell's `either throwIO pure` (or `liftEither` in MonadError),
   * named to match `AsyncIO.fromExcept`.
   *
   * Where a throw surfaces: building it throws nothing; `run()` throws the
   * failure's `Error`, on every run.
   *
   * @typeParam A - The ok value type.
   * @param except - The `Except` to lift.
   * @returns An `IO` that produces the ok value, or throws the error.
   * @example
   * import { Except, IO } from '@b-jones-rfd/func-help'
   *
   * const port: number = IO.fromExcept(Except.ok(80)).run() // 80
   * // IO.fromExcept(Except.failed(new Error('bad'))).run() throws that Error
   */
  static fromExcept<A>(except: Except<A>): IO<A> {
    return new IO<A>(SYNC, () =>
      except.fold<A>(
        (e) => {
          throw e
        },
        (a) => a
      )
    )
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
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of an `IO`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const value: string = IO.of('hello').run() // 'hello'
   */
  run(): A {
    const continuations: IO<unknown>[] = []
    let current: IO<unknown> = this
    for (;;) {
      try {
        for (;;) {
          // Descend to the first step, saving each step that follows it.
          while (current.tag >= MAP) {
            continuations.push(current)
            current = current.a as IO<unknown>
          }
          let value =
            current.tag === PURE ? current.a : (current.a as () => unknown)()
          // Apply the saved steps until a bind gives a new IO to descend into.
          for (;;) {
            const step = continuations.pop()
            if (step === undefined) return value as A
            if (step.tag === MAP) {
              value = (step.b as (a: unknown) => unknown)(value)
            } else if (step.tag === ATTEMPT) {
              value = Except.ok(value)
            } else {
              const next = (step.b as (a: unknown) => unknown)(value)
              if (!(next instanceof IO)) {
                throw new TypeError('IO#bind: f must return an IO')
              }
              current = next
              break
            }
          }
        }
      } catch (e) {
        // Drop the steps above the nearest attempt, which captures the throw;
        // with no attempt left, the throw escapes run().
        let step: IO<unknown> | undefined
        do step = continuations.pop()
        while (step !== undefined && step.tag !== ATTEMPT)
        if (step === undefined) throw e
        current = IO.of(Except.failed(toError(e)))
      }
    }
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
    return new IO<B>(MAP, this, f)
  }

  /**
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * The effect still runs, once per `run()`. A throw from it is thrown
   * from `run()`.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns An `IO` that runs this effect and produces `value`.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const lines: string[] = []
   * const save = IO.from(() => lines.push('saved'))
   * save.as('done').run() // 'done', and lines holds 'saved'
   */
  as<B>(value: B): IO<B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * The effect still runs, once per `run()`. A throw from it is thrown
   * from `run()`.
   *
   * @returns An `IO` that runs this effect and produces `undefined`.
   * @example
   * import { IO, type Unit } from '@b-jones-rfd/func-help'
   *
   * const lines: string[] = []
   * const save: IO<Unit> = IO.from(() => lines.push('saved')).asUnit()
   */
  asUnit(): IO<Unit> {
    return this.map((): Unit => undefined)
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
    return new IO<B>(BIND, this, f)
  }

  /**
   * Flatten an `IO` that produces an `IO` into one that runs the outer
   * effect, then the inner one, and produces the inner value.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like
   * `IO.sequence`, because a method can't require its value to be an
   * `IO` itself without a `this` parameter. `IO.join(m)` is the same as
   * `m.bind((inner) => inner)`.
   *
   * Nothing runs until `run()`. A throw from either layer is thrown from
   * `run()`.
   *
   * @typeParam A - The inner value type.
   * @param nested - The `IO` that produces an `IO`.
   * @returns An `IO` that runs both layers in order.
   * @example
   * import { IO } from '@b-jones-rfd/func-help'
   *
   * const pick = IO.from(() => IO.of('chosen'))
   * IO.join(pick).run() // 'chosen'
   */
  static join<A>(nested: IO<IO<A>>): IO<A> {
    return nested.bind((inner) => inner)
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
    return this.map((val) => {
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
   * returns is not awaited, so `attempt` does not capture its rejection; use
   * `AsyncIO#attempt` for that.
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
    return new IO<Except<A>>(ATTEMPT, this)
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
    // Chain the items as bind steps, so the run loop runs them without a
    // nested run() per item. Each run starts a fresh array.
    return IO.of(undefined).bind(() => {
      const values: A[] = []
      const from = (i: number): IO<A[]> =>
        i === copy.length
          ? IO.of(values)
          : f(copy[i] as T, i).bind((a) => {
              values.push(a)
              return from(i + 1)
            })
      return from(0)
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
   * `as const`. An array gives an array. An inline `IO.failed(e)` gives
   * `never` at its position; name the type, as in `IO.failed<string>(e)`, to
   * give it one.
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
  static sequence<const T extends readonly unknown[]>(
    items: IOs<T>
  ): IO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    const ios = items as unknown as readonly IO<unknown>[]
    return IO.traverse(ios, (m) => m) as unknown as IO<{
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
   * When a yielded step throws, the block is abandoned there: a `catch` or
   * `finally` around the `yield*` does not run. To handle the error in the
   * block, bind `yield* m.attempt()`.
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
