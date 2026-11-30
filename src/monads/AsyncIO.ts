/**
 * The `AsyncIO` monad: a lazy wrapper for promise-returning side effects, for
 * callers who want to compose async work before choosing when it runs.
 *
 * @module
 */

import type { Monad } from '../types.js'
import { Do } from '../utils/Do.js'
import { toError } from '../utils/toError.js'
import { Except } from './Except.js'
import type { IO } from './IO.js'
import type { ValueOf } from '../utils/typeOf.js'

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
  private constructor(private readonly effect: () => Promise<A>) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a plain value into `AsyncIO` without performing any effect.
   *
   * Named `of` rather than Haskell's `pure` / `return`, to match the other
   * monads in this package.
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
    return new AsyncIO(() => Promise.resolve(value))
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
    return new AsyncIO(effect)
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
    return new AsyncIO(() => Promise.resolve(io.run()))
  }

  /**
   * Lift an `Except` into `AsyncIO`: ok resolves to the value, and a failure
   * rejects with its `Error` itself.
   *
   * Nothing in it calls caller code, so it never throws. If the ok value is a
   * promise, it is awaited, as `AsyncIO.of` awaits one.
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
    return new AsyncIO(() =>
      except.fold<Promise<A>>(
        (e) => Promise.reject(e),
        (a) => Promise.resolve(a)
      )
    )
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Perform the effect, and every effect composed into it, and resolve to the
   * result.
   *
   * Any error, including one the effect throws before returning a promise,
   * rejects the returned promise.
   *
   * @returns A promise of the effect's result.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const value: string = await AsyncIO.of('done').run() // 'done'
   */
  run(): Promise<A> {
    try {
      return this.effect()
    } catch (e) {
      return Promise.reject(e)
    }
  }

  /**
   * Transform the resolved value with a plain function.
   *
   * If `f` throws, the promise returned by `run()` rejects with that error.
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
    return new AsyncIO(() => this.effect().then(f))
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
    return new AsyncIO(() => this.effect().then((a) => f(a).run()))
  }

  /**
   * Run a synchronous side effect on the resolved value and pass the value on
   * unchanged.
   *
   * If `sideEffect` throws, the promise returned by `run()` rejects with that error.
   *
   * @param sideEffect - The function to call with the resolved value.
   * @returns An `AsyncIO` that resolves to the same value as this one.
   * @example
   * import { AsyncIO } from '@b-jones-rfd/func-help'
   *
   * const logged = AsyncIO.of('ready').tap((s) => console.log(s))
   * const s: string = await logged.run() // logs 'ready', returns 'ready'
   */
  tap(sideEffect: (a: A) => void): AsyncIO<A> {
    return new AsyncIO(() =>
      this.effect().then((a) => {
        sideEffect(a)
        return a
      })
    )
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
    return new AsyncIO(() =>
      this.run().then(
        (a) => Except.ok(a),
        (e: unknown) => Except.failed<A>(toError(e))
      )
    )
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
    return new AsyncIO(async () => {
      const values: A[] = []
      for (let i = 0; i < copy.length; i++) {
        values.push(await f(copy[i] as T, i).run())
      }
      return values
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
   * with no `as const`. An array gives an array.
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
  static sequence<const T extends readonly AsyncIO<any>[]>(
    items: T
  ): AsyncIO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    return AsyncIO.traverse(items, (m) => m) as unknown as AsyncIO<{
      -readonly [K in keyof T]: ValueOf<T[K]>
    }>
  }

  /**
   * An `AsyncIO` that applies `f` to every item and runs all the `AsyncIO`s
   * it returns at the same time, resolving to the results as one array in
   * input order (not the order they finish). An empty array gives `[]`.
   *
   * Every item starts at once; there is no limit on how many run together.
   * The first rejection in time rejects the promise `run()` returns, as with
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
    return new AsyncIO(() =>
      Promise.all(
        copy.map((item, i) => {
          // A throw from f becomes this item's rejection, so every item still
          // starts and Promise.all observes every rejection.
          try {
            return f(item, i).run()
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
   * A typed `Promise.all`: every item starts at once, the first rejection in
   * time rejects the promise `run()` returns, and the others keep running
   * (no cancellation) with their rejections observed. Nothing runs until
   * `run()`, and every `run()` runs every item again. The array is copied
   * when the `AsyncIO` is built.
   *
   * This is `concurrently` from Haskell's `async` package, with one departure:
   * Haskell's takes two actions and returns a pair, and this one takes any
   * number. A tuple gives a tuple: `[AsyncIO<number>, AsyncIO<string>]` gives
   * `AsyncIO<[number, string]>`, with no `as const`. An array gives an array.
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
  static concurrently<const T extends readonly AsyncIO<any>[]>(
    items: T
  ): AsyncIO<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    return AsyncIO.mapConcurrently(items, (m) => m) as unknown as AsyncIO<{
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
