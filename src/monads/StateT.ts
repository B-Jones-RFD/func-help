/**
 * The state monad transformer: `StateT` threads a state through a chain of
 * steps run inside another monad, for callers who need state and that monad's
 * effect (a Left, an IO) together.
 *
 * @module
 */

import type { Monad, StatePair } from '../types.js'

/**
 * A stateful computation over a wrapped monad, built now and run later from an
 * initial state.
 *
 * Nothing runs until `run`, `eval` or `exec`, so one program can be run again
 * from a different initial state.
 *
 * Haskell's `StateT s m a` finds `m`'s `return` through the `Monad` type
 * class; TypeScript has no type classes, so every static takes it explicitly
 * as `Mof`.
 *
 * The wrapped monad's type is not tracked, so `run`, `eval` and `exec` return
 * the bare `Monad` interface; cast the result to the concrete monad you
 * wrapped, as the example does, to use its extractors.
 *
 * A throw in a caller-supplied function surfaces when the StateT is run
 * (`run()`, `eval()` or `exec()`), the way the wrapped monad surfaces a throw
 * from its own `map`/`bind`: at once for Either or Except, or when the
 * returned IO is run.
 *
 * @typeParam S The state type.
 * @typeParam A The value type.
 * @category StateT
 * @example
 * import {
 *   Either,
 *   StateT,
 *   type Monad,
 *   type StatePair,
 * } from '@b-jones-rfd/func-help'
 *
 * // Either's `of`, typed to the `Monad` interface every static takes.
 * const ofEither = <T>(t: T): Monad<T> => Either.of(t)
 *
 * const increment = StateT.modify<number>((n) => n + 1, ofEither)
 * const getCount = StateT.get<number>(ofEither)
 * const log = (msg: string) =>
 *   StateT.lift<number, void>(ofEither(console.log(msg)), ofEither)
 *
 * const program = increment
 *   .bind(() => log('incremented'))
 *   .bind(() => increment)
 *   .bind(() => getCount)
 *
 * // `run` returns the bare `Monad` interface; cast to the monad you wrapped.
 * const result = program.run(0) as Either<string, StatePair<number, number>>
 * result.fold(
 *   (e) => console.error('Error:', e),
 *   ([count, finalState]) => console.log(count, finalState)
 * ) // logs 'incremented', then 2 2
 */
export class StateT<S, A> {
  private readonly runStateT: (state: S) => Monad<StatePair<S, A>>
  private readonly Mof: <T>(value: T) => Monad<T>

  private constructor(
    run: (s: S) => Monad<StatePair<S, A>>,
    ofF: <T>(value: T) => Monad<T>
  ) {
    this.runStateT = run
    this.Mof = ofF
  }

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Make a StateT that returns `value` and leaves the state unchanged.
   *
   * Haskell's `return` (or `pure`).
   *
   * @typeParam S The state type; give it explicitly, as nothing here infers it.
   * @typeParam A The value type.
   * @param value - The value to return.
   * @param Mof - The wrapped monad's `of`, used to wrap the result pair.
   * @returns A StateT that yields `value` and the state it was given.
   */
  static of<S, A>(value: A, Mof: <T>(value: T) => Monad<T>): StateT<S, A> {
    return new StateT((s) => Mof([value, s]), Mof)
  }

  /**
   * Lift a value of the wrapped monad into StateT, leaving the state unchanged.
   *
   * Haskell's `lift` from `MonadTrans`.
   *
   * @typeParam S The state type; give it explicitly, as nothing here infers it.
   * @typeParam A The value type inside `ma`.
   * @param ma - The wrapped monad's value; a Left or other failure in it
   *   short-circuits the rest of the chain when run.
   * @param Mof - The wrapped monad's `of`. `lift` wraps through `ma` itself, so
   *   it only carries `Mof` on to the StateT it returns.
   * @returns A StateT that yields `ma`'s value and the state it was given.
   */
  static lift<S, A>(
    ma: Monad<A>,
    Mof: <T>(value: T) => Monad<T>
  ): StateT<S, A> {
    return new StateT((s) => ma.map((a) => [a, s]), Mof)
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Map the value.
   * If `f` throws, the error surfaces when the StateT is run, as the wrapped
   * monad's `map` surfaces it.
   *
   * Haskell's `fmap`.
   *
   * @typeParam B New value type
   * @param f - The function to apply to the value; the state passes through.
   * @returns A StateT that yields `f(value)` and the same state.
   */
  map<B>(f: (a: A) => B): StateT<S, B> {
    return new StateT(
      (s) => this.runStateT(s).map(([a, s1]) => [f(a), s1] as StatePair<S, B>),
      this.Mof
    )
  }

  /**
   * Chain a stateful step that depends on the value, passing it the state this
   * step left.
   * If `f` throws, the error surfaces when the StateT is run, as the wrapped
   * monad's `bind` surfaces it.
   *
   * Haskell's `>>=`.
   *
   * @typeParam B New value type
   * @param f - The next step, given this step's value.
   * @returns A StateT that runs this step, then the one `f` returns.
   * @example
   * import {
   *   Either,
   *   StateT,
   *   type Monad,
   *   type StatePair,
   * } from '@b-jones-rfd/func-help'
   *
   * const ofEither = <T>(t: T): Monad<T> => Either.of(t)
   *
   * const tenfold = StateT.get<number>(ofEither).bind((n) =>
   *   StateT.put<number>(n * 10, ofEither)
   * )
   * const result = tenfold.run(3) as Either<string, StatePair<number, void>>
   * // Right([undefined, 30])
   */
  bind<B>(f: (a: A) => StateT<S, B>): StateT<S, B> {
    return new StateT(
      (s0) => this.runStateT(s0).bind(([a, s1]) => f(a).runStateT(s1)),
      this.Mof
    )
  }

  /**
   * Make a StateT that returns the current state without modifying it.
   *
   * @typeParam S The state type.
   * @param Mof - The wrapped monad's `of`, used to wrap the result pair.
   * @returns A StateT that yields the state as its value.
   */
  static get<S>(Mof: <T>(value: T) => Monad<T>): StateT<S, S> {
    return new StateT((s) => Mof([s, s]), Mof)
  }

  /**
   * Make a StateT that replaces the current state.
   *
   * @typeParam S The state type.
   * @param newState - The state to put in place of the current one.
   * @param Mof - The wrapped monad's `of`, used to wrap the result pair.
   * @returns A StateT that yields `undefined` and `newState` as the state.
   */
  static put<S>(newState: S, Mof: <T>(value: T) => Monad<T>): StateT<S, void> {
    return new StateT(() => Mof([undefined, newState]), Mof)
  }

  /**
   * Make a StateT that applies a transformation to the state.
   * `f` runs when the StateT is run; if it throws, the error surfaces then, as
   * the wrapped monad surfaces it.
   *
   * @typeParam S The state type.
   * @param f - The function from the current state to the next.
   * @param Mof - The wrapped monad's `of`, used to wrap the result pair.
   * @returns A StateT that yields `undefined` and `f(state)` as the state.
   */
  static modify<S>(
    f: (s: S) => S,
    Mof: <T>(value: T) => Monad<T>
  ): StateT<S, void> {
    return new StateT((s) => Mof([undefined, f(s)]), Mof)
  }

  /**
   * Make a StateT that projects a value from the state without modifying it.
   * `f` runs when the StateT is run; if it throws, the error surfaces then, as
   * the wrapped monad surfaces it.
   *
   * @typeParam S The state type.
   * @typeParam A The projected value type.
   * @param f - The function from the state to the value.
   * @param Mof - The wrapped monad's `of`, used to wrap the result pair.
   * @returns A StateT that yields `f(state)` and the same state.
   */
  static gets<S, A>(
    f: (s: S) => A,
    Mof: <T>(value: T) => Monad<T>
  ): StateT<S, A> {
    return new StateT((s) => Mof([f(s), s]), Mof)
  }

  /**
   * Run from `initial`, giving the wrapped monad with both result and final
   * state.
   *
   * Haskell's `runStateT`. The return is the bare `Monad` interface because
   * the wrapped monad's type is not tracked; cast it to the concrete monad,
   * for example `program.run(0) as Either<string, StatePair<number, number>>`.
   *
   * @param initial - The state to start from.
   * @returns The wrapped monad holding the `[value, finalState]` pair.
   */
  run(initial: S): Monad<StatePair<S, A>> {
    return this.runStateT(initial)
  }

  /**
   * Run from `initial`, keeping only the computed result, within the wrapped
   * monad.
   *
   * Haskell's `evalStateT`. Cast the result to the concrete monad, as for
   * `run`.
   *
   * @param initial - The state to start from.
   * @returns The wrapped monad holding the value.
   */
  eval(initial: S): Monad<A> {
    return this.runStateT(initial).map(([a]) => a)
  }

  /**
   * Run from `initial`, keeping only the final state, within the wrapped
   * monad.
   *
   * Haskell's `execStateT`. Cast the result to the concrete monad, as for
   * `run`.
   *
   * @param initial - The state to start from.
   * @returns The wrapped monad holding the final state.
   */
  exec(initial: S): Monad<S> {
    return this.runStateT(initial).map(([, s]) => s)
  }
}
