/**
 * The `AsyncIO` monad: a lazy wrapper for promise-returning side effects, for
 * callers who want to compose async work before choosing when it runs.
 *
 * @module
 */

import type { Monad, Unit } from '../types.js'
import { Do } from '../utils/Do.js'
import { toError } from '../utils/toError.js'
import { Except } from './Except.js'
import type { IO } from './IO.js'
import type { AsyncIOs, ValueOf } from '../utils/typeOf.js'

// The kinds of step an AsyncIO is built from. `run` walks them in a loop, so
// a chain of any depth starts without one stack frame per step, and then
// builds the same promise chain 0.7.1 built, so callbacks run at the same
// points. Every kind from MAP up holds its source AsyncIO in `a`, which is how
// the loop finds the first step of a chain.
/** `a` is the value. */
const PURE = 0
/** `a` is the effect, which returns a promise. */
const ASYNC = 1
/**
 * `a` is a function that gives the AsyncIO to run, called as the loop reaches
 * it, with nothing awaited first.
 */
const DEFER = 2
/** `a` is the source AsyncIO, `b` the function applied to its value. */
const MAP = 3
/** `a` is the source AsyncIO, `b` the function that gives the next AsyncIO. */
const BIND = 4
/** `a` is the source AsyncIO, whose rejections this step captures. */
const ATTEMPT = 5
/**
 * `a` is the source AsyncIO, `b` a function that takes the promise of its
 * value and gives the promise of this step's value.
 */
const THEN = 6

// How many runs may be nested on the stack at once: a run started inside
// another run's effect, as mapConcurrently starts its items. Past this a run
// starts one microtask later, on a fresh stack. 256 keeps 0.7.1's timing for
// every nesting depth that 0.7.1 itself handled safely (it overflowed at
// about 1,000 levels on a small stack), while keeping the stack far from
// overflow in any engine.
const NEST_LIMIT = 256
let nesting = 0

// What the many-value statics say about an item of another kind. Not bind's
// message, because a caller of sequence or concurrently passed no function.
const ITEM_KIND = 'AsyncIO: every item must be an AsyncIO'

// The kind check for a bind step's result, and for each item of traverse and
// mapConcurrently, which sequence and concurrently are built on.
const checked = (
  next: unknown,
  message = 'AsyncIO#bind: f must return an AsyncIO'
): AsyncIO<unknown> => {
  if (!(next instanceof AsyncIO)) throw new TypeError(message)
  return next as AsyncIO<unknown>
}

/**
 * A lazy, composable description of an async side effect that runs only when
 * `run()` is called.
 *
 * Keeping the effect unexecuted until `run()` lets a program be built from
 * small pieces and kept referentially transparent; nothing happens at
 * construction time.
 *
 * Every error, including a synchronous throw from the `from` effect or a throw in
 * a caller-supplied function, rejects the promise `run()` returns; `run()` never
 * throws.
 *
 * Haskell's `IO` already covers asynchronous work, so `AsyncIO` is this
 * package's addition: it gives promise-returning effects their own type.
 *
 * @typeParam A - The value the effect resolves to.
 * @category AsyncIO
 * @example
 * import { AsyncIO } from '@b-jones-rfd/func-help'
 *
 * const fetchName = AsyncIO.from(() => Promise.resolve('Ada'))
 *
 * const greet = fetchName
 *   .map((name) => `Hello, ${name}`)
 *   .tap((greeting) => console.log(greeting))
 *
 * const greeting: string = await greet.run() // logs and returns 'Hello, Ada'
 */
export class AsyncIO<A> implements Monad<A> {
  private constructor(
    private readonly tag: number,
    private readonly a: unknown,
    private readonly b?: unknown
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a plain value into `AsyncIO` without performing any effect.
   *
   * Named `of` rather than Haskell's `pure` / `return`, to match the other
   * monads in this package.
   *
   * If `value` is a promise, it is awaited, so `run()` resolves to what the
   * promise resolves to, but the type still says `AsyncIO<Promise<…>>`. Use
   * `AsyncIO.from` for a promise.
   *
   * @param value - The value the effect resolves to.
   * @returns An `AsyncIO` whose `run()` resolves to `value`.
   * @typeParam A - The type of `value`.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const answer = AsyncIO.of(42)
   * const n: number = await answer.run() // 42
   */
  static of<A>(value: A): AsyncIO<A> {
    return new AsyncIO<A>(PURE, value)
  }

  /**
   * Wrap a promise-returning side effect without running it.
   *
   * Taking a thunk rather than a promise is what keeps the effect lazy: a
   * promise has already started by the time it exists.
   *
   * If `effect` throws synchronously or its promise rejects, the promise
   * `run()` returns rejects with that error.
   *
   * Haskell has no counterpart, as for `IO.from`.
   *
   * @param effect - The async side effect to defer until `run()`.
   * @returns An `AsyncIO` that calls `effect` each time it is run.
   * @typeParam A - The value `effect` resolves to.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const now = AsyncIO.from(() => Promise.resolve(Date.now()))
   * const ms: number = await now.run()
   */
  static from<A>(effect: () => Promise<A>): AsyncIO<A> {
    return new AsyncIO<A>(ASYNC, effect)
  }

  /**
   * Lift an `IO` into `AsyncIO`. The IO runs each time the `AsyncIO` runs,
   * not when it is built.
   *
   * If the IO throws, the promise `run()` returns rejects with that error.
   * If the IO produces a promise, it is awaited, as `AsyncIO.of` awaits one;
   * the type still says `AsyncIO<Promise<…>>`, so lift an `IO<Promise<A>>`
   * with `AsyncIO.from(() => io.run())` instead.
   *
   * This is Haskell's `liftIO`, named after the package's `from*`
   * constructors.
   *
   * @typeParam A - The value the IO produces.
   * @param io - The `IO` to run inside this one.
   * @returns An `AsyncIO` that runs `io` and resolves to its value.
   * @example
   * import { AsyncIO, IO } from '@b-jones-rfd/func-help'
   *
   * const port = IO.from(() => 8080)
   * const n: number = await AsyncIO.fromIO(port).run() // 8080
   */
  static fromIO<A>(io: IO<A>): AsyncIO<A> {
    return new AsyncIO<A>(ASYNC, () => Promise.resolve(io.run()))
  }

  /**
   * Lift an `Except` into `AsyncIO`: ok resolves to the value, and a failure
   * rejects with its `Error` itself.
   *
   * Nothing in it calls caller code, so it never throws. If the ok value is a
   * promise, it is awaited, as `AsyncIO.of` awaits one, but the type still
   * says `AsyncIO<Promise<…>>`; use `AsyncIO.from` for a promise.
   *
   * This is Haskell's `liftEither` (MonadError), named after the package's
   * `from*` constructors. There is no `fromEither`, because a Left need not
   * be an `Error`: `mapLeft` it to an `Error`, then `Except.fromEither`, then
   * `fromExcept`.
   *
   * @typeParam A - The ok value type.
   * @param except - The `Except` to lift.
   * @returns An `AsyncIO` that resolves to the ok value, or rejects with the
   *   error.
   * @example
   * import { AsyncIO, Except } from '@b-jones-rfd/func-help'
   *
   * const parsed = Except.ok(80)
   * const n: number = await AsyncIO.fromExcept(parsed).run() // 80
   * // AsyncIO.fromExcept(Except.failed(new Error('bad'))).run() rejects with that Error
   */
  static fromExcept<A>(except: Except<A>): AsyncIO<A> {
    return new AsyncIO<A>(ASYNC, () =>
      except.fold<Promise<A>>(
        (e) => Promise.reject(e),
        (a) => Promise.resolve(a)
      )
    )
  }

  /**
   * An `AsyncIO` whose `run()` rejects with `error` itself. Building it
   * creates no promise, so an `AsyncIO.failed` that is never run leaves no
   * unhandled rejection.
   *
   * This is Haskell's `throwIO` (Control.Exception), named `failed` to match
   * `Except.failed`; Haskell's `fail` is MonadFail with a string message, so
   * that name would mislead. `A` defaults to `never` so the result is
   * assignable to any `AsyncIO<A>`. It is the same as
   * `AsyncIO.fromExcept(Except.failed(error))`, and settles at the same point.
   *
   * Where a throw surfaces: the promise `run()` returns rejects with `error`,
   * on every run; `run()` itself doesn't throw. `attempt` turns it into a
   * failed `Except` holding `error`.
   *
   * @typeParam A - The value type the result is used as.
   * @param error - The error `run()` rejects with.
   * @returns An `AsyncIO` that rejects with `error` each time it is run.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const missing: AsyncIO<number> = AsyncIO.failed(new Error('missing'))
   * const result = await missing.attempt().run()
   * result.isFailed() // true
   */
  static failed<A = never>(error: Error): AsyncIO<A> {
    return new AsyncIO<A>(ASYNC, () => Promise.reject(error))
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Perform the effect, and every effect composed into it, and resolve to the
   * result.
   *
   * Any error, including one the effect throws before returning a promise,
   * rejects the returned promise; `run()` itself never throws. The first
   * effect starts before `run()` returns, and a chain of any depth runs
   * without growing the stack.
   *
   * A run nested more than 255 levels deep (an `AsyncIO` run inside a
   * `mapConcurrently` item, inside another, and so on) starts a microtask
   * later instead of at once, so deep recursion through `mapConcurrently`
   * can't overflow the stack.
   *
   * Haskell has no safe equivalent, as for `IO#run`: the nearest function is
   * `unsafePerformIO`, so call `run()` only at the program's edge.
   *
   * @returns A promise of the effect's result.
   * @throws TypeError Never thrown: the returned promise rejects with it when a
   *   `bind` step returns a monad of another kind instead of an `AsyncIO`, or
   *   when an item of `traverse`, `sequence`, `mapConcurrently` or
   *   `concurrently` is one. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const value: string = await AsyncIO.of('done').run() // 'done'
   */
  run(): Promise<A> {
    // Past the limit, start on a fresh stack rather than nest another run.
    if (nesting >= NEST_LIMIT) return Promise.resolve().then(() => this.run())
    nesting++
    try {
      return this.start()
    } finally {
      nesting--
    }
  }

  // Descends to the first step without recursion, calls its effect, then
  // builds the promise chain for the steps above it, as 0.7.1's nested
  // effect() calls did. A long .then chain doesn't grow the stack.
  private start(): Promise<A> {
    const continuations: AsyncIO<unknown>[] = []
    let current: AsyncIO<unknown> = this
    let p: Promise<unknown> | undefined
    try {
      // Descend, saving each step that follows the first, and calling each
      // deferred step's function on the way.
      for (;;) {
        while (current.tag >= MAP) {
          continuations.push(current)
          current = current.a as AsyncIO<unknown>
        }
        if (current.tag !== DEFER) break
        // 0.7.1's traverse was an async function: a throw here rejected its
        // promise, and every step above still saw the rejection.
        try {
          current = checked((current.a as () => unknown)())
        } catch (e) {
          p = Promise.reject(e)
          break
        }
      }
      if (p === undefined) {
        if (current.tag === PURE) {
          p = Promise.resolve(current.a)
        } else {
          // Keep the effect's own promise, a subclass included, as 0.7.1 did;
          // Promise.resolve would wrap a subclass and add two microtasks.
          const own = (current.a as () => unknown)()
          p = own instanceof Promise ? own : Promise.resolve(own)
        }
      }
    } catch (e) {
      // A synchronous throw from the effect: in 0.7.1 it went straight up to
      // the nearest run(), attempt's or a traverse item's, so no step in
      // between saw it.
      while (continuations.length > 0) {
        const tag = (
          continuations[continuations.length - 1] as AsyncIO<unknown>
        ).tag
        if (tag === ATTEMPT || tag === THEN) break
        continuations.pop()
      }
      p = Promise.reject(e)
    }
    for (let i = continuations.length - 1; i >= 0; i--) {
      const step = continuations[i] as AsyncIO<unknown>
      const f = step.b as (a: unknown) => unknown
      if (step.tag === MAP) {
        p = p.then(f)
      } else if (step.tag === BIND) {
        p = p.then((a) => checked(f(a)).run())
      } else if (step.tag === ATTEMPT) {
        p = p.then(
          (a) => Except.ok(a),
          (e: unknown) => Except.failed(toError(e))
        )
      } else {
        p = (step.b as (q: Promise<unknown>) => Promise<unknown>)(p)
      }
    }
    return p as Promise<A>
  }

  /**
   * Transform the resolved value with a plain function.
   *
   * If `f` throws, the promise returned by `run()` rejects with that error.
   * If `f` returns a promise, it is awaited, but the type still says
   * `AsyncIO<Promise<B>>`; use `bind` with `AsyncIO.from` for an async step.
   *
   * This is Haskell's `fmap`, named `map` after `Array.prototype.map`.
   *
   * @param f - The function to apply to the resolved value.
   * @returns An `AsyncIO` that resolves to `f` of this one's value.
   * @typeParam B - The type `f` returns.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const length = AsyncIO.of('hello').map((s) => s.length)
   * const n: number = await length.run() // 5
   */
  map<B>(f: (a: A) => B): AsyncIO<B> {
    return new AsyncIO<B>(MAP, this, f)
  }

  /**
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * The effect still runs, once per `run()`. A throw or rejection from it
   * rejects the promise `run()` returns.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns An `AsyncIO` that runs this effect and resolves to `value`.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const save = AsyncIO.from(() => Promise.resolve(201))
   * await save.as('done').run() // 'done'
   */
  as<B>(value: B): AsyncIO<B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * The effect still runs, once per `run()`. A throw or rejection from it
   * rejects the promise `run()` returns.
   *
   * @returns An `AsyncIO` that runs this effect and resolves to `undefined`.
   * @example
   * import { AsyncIO, type Unit } from '@b-jones-rfd/func-help'
   *
   * const save = AsyncIO.from(() => Promise.resolve(201))
   * const done: AsyncIO<Unit> = save.asUnit()
   */
  asUnit(): AsyncIO<Unit> {
    return this.map((): Unit => undefined)
  }

  /**
   * Sequence a further `AsyncIO` that depends on this one's resolved value.
   *
   * This is Haskell's `>>=`.
   *
   * If `f` throws, the promise returned by `run()` rejects with that error.
   *
   * @param f - The next step, given the resolved value.
   * @returns An `AsyncIO` that runs this effect, then the one `f` returns.
   * @typeParam B - The value the next step resolves to.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const userId = AsyncIO.of(7)
   * const loadUser = (id: number) =>
   *   AsyncIO.from(() => Promise.resolve({ id, name: 'Ada' }))
   *
   * const user = await userId.bind(loadUser).run() // { id: 7, name: 'Ada' }
   */
  bind<B>(f: (a: A) => AsyncIO<B>): AsyncIO<B> {
    return new AsyncIO<B>(BIND, this, f)
  }

  /**
   * Flatten an `AsyncIO` that produces an `AsyncIO` into one that runs the
   * outer effect, then the inner one, and resolves to the inner value.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like
   * `AsyncIO.sequence`, because a method can't require its value to be an
   * `AsyncIO` itself without a `this` parameter. `AsyncIO.join(m)` is the
   * same as `m.bind((inner) => inner)`.
   *
   * Nothing runs until `run()`. A throw or rejection from either layer
   * rejects the promise `run()` returns.
   *
   * @typeParam A - The inner value type.
   * @param nested - The `AsyncIO` that produces an `AsyncIO`.
   * @returns An `AsyncIO` that runs both layers in order.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const pick = AsyncIO.of(AsyncIO.of('chosen'))
   * await AsyncIO.join(pick).run() // 'chosen'
   */
  static join<A>(nested: AsyncIO<AsyncIO<A>>): AsyncIO<A> {
    return nested.bind((inner) => inner)
  }

  /**
   * Run a synchronous side effect on the resolved value and pass the value on
   * unchanged.
   *
   * If `sideEffect` throws, the promise returned by `run()` rejects with that error.
   *
   * What `sideEffect` returns is ignored. A promise from an `async` function is
   * not awaited, and its rejection goes unhandled, so use `bind` for an async
   * effect: `bind((a) => AsyncIO.from(() => save(a)).as(a))`.
   *
   * Haskell has no direct counterpart; the nearest is
   * `io >>= \a -> f a >> pure a`.
   *
   * @param sideEffect - The synchronous function to call with the resolved
   *   value; its return is ignored.
   * @returns An `AsyncIO` that resolves to the same value as this one.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const logged = AsyncIO.of('ready').tap((s) => console.log(s))
   * const s: string = await logged.run() // logs 'ready', returns 'ready'
   */
  tap(sideEffect: (a: A) => void): AsyncIO<A> {
    return this.map((a) => {
      sideEffect(a)
      return a
    })
  }

  /**
   * Capture a rejection as data: an `AsyncIO` that runs this one and resolves
   * to an `Except`, ok holding the value or failed holding the error.
   *
   * A rejection or a synchronous throw anywhere in the chain built before
   * `attempt` becomes a failed `Except`, so the promise `run()` returns for
   * the result never rejects. A non-Error is wrapped as `Except.tryCatch`
   * wraps it, with the original as `cause`. A function chained after `attempt`
   * rejects `run()` as usual.
   *
   * This is Haskell's `try` (Control.Exception), renamed because `try` reads as
   * the statement.
   *
   * @returns An `AsyncIO` that resolves to ok holding this one's value, or
   *   failed holding the error it rejected with.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const fetchUser = AsyncIO.from(
   *   (): Promise<string> => Promise.reject(new Error('offline'))
   * )
   *
   * const result = await fetchUser.attempt().run()
   * const message = result.fold(
   *   (e) => `failed: ${e.message}`,
   *   (name) => name
   * ) // 'failed: offline'
   */
  attempt(): AsyncIO<Except<A>> {
    return new AsyncIO<Except<A>>(ATTEMPT, this)
  }

  /* -----------------------------------------------------------------------
   * Many values
   * -------------------------------------------------------------------- */

  /**
   * An `AsyncIO` that applies `f` to each item and runs the `AsyncIO` it
   * returns, one after another, and resolves to the results as one array. An
   * empty array gives `[]`.
   *
   * Each item starts only after the one before resolves; use
   * `mapConcurrently` to run them at the same time. Nothing runs, and `f` is
   * not called, until `run()`; every `run()` runs every item again. The array
   * is copied when the `AsyncIO` is built. The first rejection, or a throw
   * from `f`, rejects the promise `run()` returns, and the items after it
   * don't start.
   *
   * This is Haskell's `traverse` (also `mapM`). Like `Array#map`, `f` also
   * gets the item's index.
   *
   * @typeParam T - The item type.
   * @typeParam A - The value type of the `AsyncIO` `f` returns.
   * @param items - The items, in order.
   * @param f - Turns one item into an `AsyncIO`, given the item and its index.
   * @returns An `AsyncIO` that resolves to every result in input order.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const load = (id: number): AsyncIO<string> =>
   *   AsyncIO.from(() => Promise.resolve(`user ${id}`))
   *
   * const users: string[] = await AsyncIO.traverse([1, 2], load).run()
   * // ['user 1', 'user 2'], loaded one after another
   */
  static traverse<T, A>(
    items: readonly T[],
    f: (item: T, index: number) => AsyncIO<A>
  ): AsyncIO<A[]> {
    const copy = Array.from(items)
    // The first item is descended into by the same loop, so it starts before
    // run() returns and recursion through traverse doesn't nest runs. The
    // rest run as 0.7.1's async function ran them, one after another.
    return new AsyncIO<A[]>(DEFER, () => {
      if (copy.length === 0) return new AsyncIO<A[]>(ASYNC, async () => [])
      return new AsyncIO<A[]>(
        THEN,
        checked(f(copy[0] as T, 0), ITEM_KIND),
        async (first: Promise<A>) => {
          const values: A[] = [await first]
          for (let i = 1; i < copy.length; i++) {
            const item = checked(f(copy[i] as T, i), ITEM_KIND) as AsyncIO<A>
            values.push(await item.run())
          }
          return values
        }
      )
    })
  }

  /**
   * Turn an array of `AsyncIO`s into one `AsyncIO` that runs them one after
   * another and resolves to their results as an array. An empty array gives
   * `[]`.
   *
   * Each item starts only after the one before resolves; use `concurrently`
   * to run them at the same time. Nothing runs until `run()`, and every
   * `run()` runs every item again. The array is copied when the `AsyncIO` is
   * built. The first rejection rejects the promise `run()` returns, and the
   * items after it don't start.
   *
   * This is Haskell's `sequence` (Data.Traversable). A tuple gives a tuple:
   * `[AsyncIO<number>, AsyncIO<string>]` gives `AsyncIO<[number, string]>`,
   * with no `as const`. An array gives an array. An inline
   * `AsyncIO.failed(e)` gives `never` at its position; name the type, as in
   * `AsyncIO.failed<string>(e)`, to give it one.
   *
   * @typeParam T - The array or tuple of `AsyncIO`s.
   * @param items - The `AsyncIO`s, in order.
   * @returns An `AsyncIO` that resolves to the results in input order (a
   *   tuple for a tuple).
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const [host, port] = await AsyncIO.sequence([
   *   AsyncIO.of('localhost'),
   *   AsyncIO.from(() => Promise.resolve(8080)),
   * ]).run()
   * // host: string, port: number
   */
  static sequence<const T extends readonly unknown[]>(
    items: AsyncIOs<T>
  ): AsyncIO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    const asyncIOs = items as unknown as readonly AsyncIO<unknown>[]
    return AsyncIO.traverse(asyncIOs, (m) => m) as unknown as AsyncIO<{
      -readonly [K in keyof T]: ValueOf<T[K]>
    }>
  }

  /**
   * An `AsyncIO` that applies `f` to every item and runs all the `AsyncIO`s
   * it returns at the same time, resolving to the results as one array in
   * input order (not the order they finish). An empty array gives `[]`.
   *
   * Every item starts at once; there is no limit on how many run together.
   * An item nested more than 255 runs deep (inside another `mapConcurrently`
   * item, and so on) starts a microtask later instead, as `run` says. The
   * first rejection in time rejects the promise `run()` returns, as with
   * `Promise.all`. The other items keep running, because `AsyncIO` has no
   * cancellation, and their rejections are observed, so none goes unhandled.
   * A synchronous throw from `f` counts as that item's rejection, and `f` is
   * still called for every item. Nothing runs, and `f` is not called, until
   * `run()`; every `run()` runs every item again. The array is copied when
   * the `AsyncIO` is built.
   *
   * This is `mapConcurrently` from Haskell's `async` package. Use `traverse`
   * to run the items one after another.
   *
   * @typeParam T - The item type.
   * @typeParam A - The value type of the `AsyncIO` `f` returns.
   * @param items - The items.
   * @param f - Turns one item into an `AsyncIO`, given the item and its index.
   * @returns An `AsyncIO` that resolves to every result in input order.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const load = (id: number): AsyncIO<string> =>
   *   AsyncIO.from(() => Promise.resolve(`user ${id}`))
   *
   * const users: string[] = await AsyncIO.mapConcurrently([1, 2], load).run()
   * // ['user 1', 'user 2'], loaded at the same time
   */
  static mapConcurrently<T, A>(
    items: readonly T[],
    f: (item: T, index: number) => AsyncIO<A>
  ): AsyncIO<A[]> {
    const copy = Array.from(items)
    return new AsyncIO<A[]>(ASYNC, () =>
      Promise.all(
        copy.map((item, i) => {
          // A throw from f, or an item of another kind, becomes this item's
          // rejection, so every item still starts and Promise.all observes
          // every rejection.
          try {
            return (checked(f(item, i), ITEM_KIND) as AsyncIO<A>).run()
          } catch (e) {
            return Promise.reject(e)
          }
        })
      )
    )
  }

  /**
   * Run every `AsyncIO` in an array at the same time, resolving to their
   * results as an array in input order. An empty array gives `[]`.
   *
   * A typed `Promise.all`: every item starts at once (a microtask later when
   * nested more than 255 runs deep, as `run` says), the first rejection in
   * time rejects the promise `run()` returns, and the others keep running
   * (no cancellation) with their rejections observed. Nothing runs until
   * `run()`, and every `run()` runs every item again. The array is copied
   * when the `AsyncIO` is built.
   *
   * This is `concurrently` from Haskell's `async` package, with one departure:
   * Haskell's takes two actions and returns a pair, and this one takes any
   * number. A tuple gives a tuple: `[AsyncIO<number>, AsyncIO<string>]` gives
   * `AsyncIO<[number, string]>`, with no `as const`. An array gives an array.
   * An inline `AsyncIO.failed(e)` gives `never` at its position; name the type,
   * as in `AsyncIO.failed<string>(e)`, to give it one.
   * Use `sequence` to run them one after another.
   *
   * @typeParam T - The array or tuple of `AsyncIO`s.
   * @param items - The `AsyncIO`s.
   * @returns An `AsyncIO` that resolves to the results in input order (a
   *   tuple for a tuple).
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const [user, settings] = await AsyncIO.concurrently([
   *   AsyncIO.from(() => Promise.resolve({ name: 'Ada' })),
   *   AsyncIO.from(() => Promise.resolve({ theme: 'dark' })),
   * ]).run()
   * // user.name and settings.theme are typed
   */
  static concurrently<const T extends readonly unknown[]>(
    items: AsyncIOs<T>
  ): AsyncIO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    const asyncIOs = items as unknown as readonly AsyncIO<unknown>[]
    return AsyncIO.mapConcurrently(asyncIOs, (m) => m) as unknown as AsyncIO<{
      -readonly [K in keyof T]: ValueOf<T[K]>
    }>
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Build an `AsyncIO` from a `do` block: Haskell's `do` notation, with
   * `x <- m` written `const x = yield* m`.
   *
   * The block is a plain generator function, not an async one: each
   * `yield* m` waits for `m` and binds what it resolves to, typed with no
   * annotation. Nothing in the block runs until `run()` is called, and every
   * `run()` starts the block afresh. A throw in the block rejects the promise
   * `run()` returns. A plain `yield` (without `*`) binds `unknown`; use
   * `yield*`.
   *
   * When a yielded step rejects, the block is abandoned there: a `catch` or
   * `finally` around the `yield*` does not run. To handle the error in the
   * block, bind `yield* m.attempt()`.
   *
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s AsyncIOs and returns
   *   the result.
   * @returns An `AsyncIO` that runs the block and resolves to what it
   *   returns.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const loadUser = (id: number) =>
   *   AsyncIO.from(() => Promise.resolve({ id, name: 'Ada' }))
   *
   * const greeting = AsyncIO.do(function* () {
   *   const id = yield* AsyncIO.of(7) // number
   *   const user = yield* loadUser(id) // { id: number; name: string }
   *   return `Hello, ${user.name}`
   * }) // AsyncIO<string>
   *
   * await greeting.run() // 'Hello, Ada'
   */
  static do<A>(
    block: () => Generator<AsyncIO<unknown>, A, unknown>
  ): AsyncIO<A> {
    return Do.run(AsyncIO.of, block) as AsyncIO<A>
  }

  /**
   * Let `yield*` bind this AsyncIO inside a `do` block: yields this AsyncIO
   * and returns the value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...asyncIO]` is a
   * one-element array holding this AsyncIO itself, and does not run it.
   *
   * @returns A generator that yields this AsyncIO once.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const n = await AsyncIO.do(function* () {
   *   const x = yield* AsyncIO.of(2) // calls this method
   *   return x * 2
   * }).run() // 4
   */
  *[Symbol.iterator](): Generator<this, A, unknown> {
    return (yield this) as A
  }
}
