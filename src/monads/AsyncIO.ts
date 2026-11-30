/**
 * The `AsyncIO` monad: a lazy wrapper for promise-returning side effects, for
 * callers who want to compose async work before choosing when it runs.
 *
 * @module
 */

import type { Monad } from '../types.js'
import { Do } from '../utils/Do.js'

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
