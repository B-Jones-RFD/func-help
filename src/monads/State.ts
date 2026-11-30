/**
 * Haskell's State monad (mtl's `Control.Monad.State`): computations that
 * thread a state value through a chain of steps without mutable variables.
 * For callers who want `get`/`put`/`modify` style code in TypeScript.
 *
 * @module
 */

import type { Monad, StatePair } from '../types.js'

/**
 * A computation that takes a state of type `S` and yields a value of type `A`
 * together with the next state.
 *
 * Nothing runs until `run()`, `eval()` or `exec()` is called with an initial
 * state, so a State can be built once and run against many starting states.
 *
 * A throw in a caller-supplied function is thrown from `run()`, `eval()` or
 * `exec()`, not from the call that built the State.
 *
 * @typeParam S - The state threaded through the computation.
 * @typeParam A - The value the computation yields.
 * @category State
 * @example
 * import { State } from '@b-jones-rfd/func-help'
 *
 * const increment = State.modify<number>((n) => n + 1)
 * const getCount = State.get<number>()
 *
 * const program = increment
 *   .flatMap(() => increment)
 *   .flatMap(() => getCount)
 *
 * const [result, finalState] = program.run(0)
 * // result === 2, finalState === 2
 */
export class State<S, A> implements Monad<A> {
  private constructor(
    private readonly runState: (state: S) => StatePair<S, A>
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a value into State, leaving the state unchanged.
   *
   * Haskell's `return` (or `pure`) for `State s`.
   *
   * @typeParam S - The state type.
   * @typeParam A - The value type.
   * @param value - The value the computation yields.
   * @returns A State that yields `value` and passes the state through.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.return<number, string>('ok').run(5) // ['ok', 5]
   * @deprecated Use {@link State.of} instead (Haskell's `pure`).
   *   `State.return` is removed in 0.6.0.
   */
  static return<S, A>(value: A): State<S, A> {
    return new State((s) => [value, s])
  }

  /**
   * Lift a value into State, leaving the state unchanged.
   *
   * An alias of {@link State.return} under the name JavaScript libraries
   * (Fantasy Land) use; Haskell has no `of`.
   *
   * @typeParam S - The state type.
   * @typeParam A - The value type.
   * @param value - The value the computation yields.
   * @returns A State that yields `value` and passes the state through.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.of<number, string>('ok').eval(5) // 'ok'
   */
  static of<S, A>(value: A): State<S, A> {
    return State.return(value)
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Transform the value the computation yields; the state is untouched.
   *
   * Haskell's `fmap`.
   * If `f` throws, the error is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam B - The new value type.
   * @param f - The function to apply to the value.
   * @returns A State that yields `f(value)` with the same state.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.get<number>().map((n) => `count: ${n}`).eval(3) // 'count: 3'
   */
  map<B>(f: (a: A) => B): State<S, B> {
    return new State((s0) => {
      const [a, s1] = this.runState(s0)
      return [f(a), s1]
    })
  }

  /**
   * Sequence a step that depends on this step's value, passing the state
   * from one to the next.
   *
   * Haskell's `>>=`.
   * If `f` throws, the error is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam B - The new value type.
   * @param f - The next step, given this step's value.
   * @returns A State that runs this step, then the State `f` returns.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * const double = State.get<number>().flatMap((n) => State.put(n * 2))
   * double.exec(4) // 8
   * @deprecated Use {@link bind} instead, which is the same
   *   operation (Haskell's `>>=`). `flatMap` is removed in 0.6.0.
   */
  flatMap<B>(f: (a: A) => State<S, B>): State<S, B> {
    return new State((s0) => {
      const [a, s1] = this.runState(s0)
      return f(a).runState(s1)
    })
  }

  /**
   * Alias of {@link flatMap}. If `f` throws, the error is thrown from `run()`,
   * `eval()` or `exec()`.
   *
   * Named after Haskell's `>>=`, which is read "bind".
   *
   * @param f - The next step, given this step's value.
   * @returns A State that runs this step, then the State `f` returns.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.get<number>().bind((n) => State.put(n + 1)).exec(1) // 2
   */
  bind = this.flatMap

  /* -----------------------------------------------------------------------
   * Execution
   * -------------------------------------------------------------------- */

  /**
   * Run the computation from an initial state and return the value and the
   * final state.
   *
   * Haskell's `runState`; the pair is `[result, state]`, the same order as
   * Haskell's `(a, s)`.
   *
   * @param initial - The state to start from.
   * @returns The tuple `[result, finalState]`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.gets<number, boolean>((n) => n > 0).run(2) // [true, 2]
   */
  run(initial: S): StatePair<S, A> {
    return this.runState(initial)
  }

  /**
   * Run the computation from an initial state and return only the value.
   *
   * Haskell's `evalState`.
   *
   * @param initial - The state to start from.
   * @returns The value the computation yields; the final state is dropped.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.gets<string[], number>((xs) => xs.length).eval(['a', 'b']) // 2
   */
  eval(initial: S): A {
    return this.runState(initial)[0]
  }

  /**
   * Run the computation from an initial state and return only the final
   * state.
   *
   * Haskell's `execState`.
   *
   * @param initial - The state to start from.
   * @returns The final state; the value is dropped.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.modify<number>((n) => n * 10).exec(3) // 30
   */
  exec(initial: S): S {
    return this.runState(initial)[1]
  }

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Return the underlying state function, for callers that want to run it
   * later or pass it where a plain function is expected.
   *
   * Haskell's `runState` used unapplied, as a function `s -> (a, s)`.
   *
   * @returns A function from an initial state to `[result, finalState]`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * const step = State.modify<number>((n) => n + 1).toFunction()
   * step(0) // [undefined, 1]
   */
  toFunction(): (state: S) => StatePair<S, A> {
    return this.runState
  }

  /**
   * Read the current state as the value, without changing it.
   *
   * Haskell's `get`.
   *
   * @typeParam S - The state type.
   * @returns A State that yields the current state.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.get<string>().eval('hello') // 'hello'
   */
  static get<S>(): State<S, S> {
    return new State((s) => [s, s])
  }

  /**
   * Replace the current state.
   *
   * Haskell's `put`; the value is `undefined`, standing in for Haskell's `()`.
   *
   * @typeParam S - The state type.
   * @param newState - The state to store.
   * @returns A State that sets the state to `newState`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.put(42).exec(0) // 42
   */
  static put<S>(newState: S): State<S, void> {
    return new State(() => [undefined, newState])
  }

  /**
   * Replace the state with the result of applying `f` to it.
   *
   * Haskell's `modify`.
   * If `f` throws, the error is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam S - The state type.
   * @param f - The function from the current state to the next.
   * @returns A State that sets the state to `f(state)`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.modify<string[]>((xs) => [...xs, 'b']).exec(['a']) // ['a', 'b']
   */
  static modify<S>(f: (s: S) => S): State<S, void> {
    return new State((s) => [undefined, f(s)])
  }

  /**
   * Read a value derived from the state, without changing it.
   *
   * Haskell's `gets`.
   * If `f` throws, the error is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam S - The state type.
   * @typeParam A - The derived value type.
   * @param f - The function that derives the value from the state.
   * @returns A State that yields `f(state)`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * type User = { name: string; age: number }
   * State.gets((u: User) => u.name).eval({ name: 'Ada', age: 36 }) // 'Ada'
   */
  static gets<S, A>(f: (s: S) => A): State<S, A> {
    return new State((s) => [f(s), s])
  }
}
