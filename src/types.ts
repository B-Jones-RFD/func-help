/**
 * The shared types: the `Monad` interface the classes implement, and small
 * aliases used across the package.
 *
 * @module
 */

/**
 * The shape every monad in this package has: `map` and `bind`.
 *
 * TypeScript has no higher-kinded types, so `bind` here accepts any
 * `Monad<U>`; each class narrows it to its own type. Code written against
 * `Monad` (as `Do` is) can't stop a caller mixing kinds.
 *
 * @typeParam T - The value the monad carries.
 * @category Core
 * @example
 * import { IO, type Monad } from '@b-jones-rfd/func-help'
 * const m: Monad<number> = IO.of(1).map((n) => n + 1)
 */
export interface Monad<T> {
  /**
   * Transforms the carried value, keeping the monad's context. Haskell's
   * `fmap`.
   *
   * @typeParam U - The type `f` returns.
   * @param f - Applied to the carried value.
   * @returns A monad of the same kind carrying `f`'s result.
   */
  map<U>(f: (t: T) => U): Monad<U>
  /**
   * Chains a step that itself returns a monad, flattening the result so
   * contexts don't nest. Haskell's `>>=`.
   *
   * @typeParam U - The value the returned monad carries.
   * @param f - Applied to the carried value; returns the next monad.
   * @returns The monad `f` returns, sequenced after this one.
   */
  bind<U>(f: (t: T) => Monad<U>): Monad<U>
}

/**
 * A deferred synchronous computation: the thunk `IO.from` wraps.
 *
 * No signature in the package requires it; it is offered so callers can
 * name an effect before handing it to `IO`.
 *
 * Haskell has no counterpart: there, an effect that has not run is already an
 * `IO a`.
 *
 * @typeParam A - The value the effect produces.
 * @category IO
 * @example
 * import { IO, type Effect } from '@b-jones-rfd/func-help'
 * const now: Effect<number> = () => Date.now()
 * const time = IO.from(now)
 */
export type Effect<A> = () => A

/**
 * A deferred asynchronous computation: the thunk `AsyncIO.from` wraps.
 *
 * A thunk rather than a `Promise`, because a promise has already started its
 * work; the thunk lets `AsyncIO` decide when it runs.
 *
 * Haskell has no counterpart, as for `Effect`.
 *
 * @typeParam A - The value the promise resolves to.
 * @category AsyncIO
 * @example
 * import { AsyncIO, type AsyncEffect } from '@b-jones-rfd/func-help'
 * const greet: AsyncEffect<string> = async () => 'hello'
 * const io = AsyncIO.from(greet)
 */
export type AsyncEffect<A> = () => Promise<A>

/**
 * The result of running a `State`: the value paired with the final state.
 *
 * `[A, S]` matches the order of Haskell's `runState` result, `(a, s)`, even
 * though the type parameters read state first, as in `State<S, A>`.
 *
 * @typeParam S - The state type.
 * @typeParam A - The value type.
 * @category State
 * @example
 * import { State, type StatePair } from '@b-jones-rfd/func-help'
 * const [value, state]: StatePair<number, string> = State.gets(
 *   (n: number) => `count: ${n}`,
 * ).run(3)
 */
export type StatePair<S, A> = [A, S]

/**
 * The result of a computation run only for its effect.
 *
 * It stands in for Haskell's `()`; it is `void` so ordinary functions that
 * return nothing fit without a cast. It is what `asUnit()` returns on every
 * monad.
 *
 * @category Core
 * @example
 * import { IO, type Unit } from '@b-jones-rfd/func-help'
 * const log = (msg: string): IO<Unit> =>
 *   IO.from(() => {
 *     console.log(msg)
 *   })
 */
export type Unit = void
