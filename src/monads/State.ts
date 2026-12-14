/**
 * Haskell's State monad (mtl's `Control.Monad.State`): computations that
 * thread a state value through a chain of steps without mutable variables.
 * For callers who want `get`/`put`/`modify` style code in TypeScript.
 *
 * @module
 */

import type { Monad, StatePair, Unit } from '../types.js'
import { Do } from '../utils/Do.js'

// The kinds of step a State is built from. `run` walks them in a loop,
// threading the state, so a chain of any depth runs without one stack frame
// per step. Every kind from MAP up holds its source State in `a`, which is how
// the loop finds the first step of a chain.
/** `a` is the value. */
const PURE = 0
/** No operands: the value is the state. */
const GET = 1
/** `a` is the new state. */
const PUT = 2
/** `a` is the function from the state to the next state. */
const MODIFY = 3
/** `a` is the function from the state to the value. */
const GETS = 4
/** `a` is the source State, `b` the function applied to its value. */
const MAP = 5
/** `a` is the source State, `b` the function that gives the next State. */
const BIND = 6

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
 *   .bind(() => increment)
 *   .bind(() => getCount)
 *
 * const [result, finalState] = program.run(0)
 * // result === 2, finalState === 2
 */
export class State<S, A> implements Monad<A> {
  private constructor(
    private readonly tag: number,
    private readonly a?: unknown,
    private readonly b?: unknown
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Lift a value into State, leaving the state unchanged.
   *
   * Haskell's `pure` for `State s`.
   *
   * @typeParam S - The state type.
   * @typeParam A - The value type.
   * @param value - The value the computation yields.
   * @returns A State that yields `value` and passes the state through.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.of<number, string>('ok').run(5) // ['ok', 5]
   */
  static of<S, A>(value: A): State<S, A> {
    return new State<S, A>(PURE, value)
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
    return new State<S, B>(MAP, this, f)
  }

  /**
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * The state changes exactly as this step changes it. A throw from this
   * step is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns A State that runs this step and yields `value`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.modify<number>((n) => n + 1).as('bumped').run(1) // ['bumped', 2]
   */
  as<B>(value: B): State<S, B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * The state changes exactly as this step changes it. A throw from this
   * step is thrown from `run()`, `eval()` or `exec()`.
   *
   * @returns A State that runs this step and yields `undefined`.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.get<number>().asUnit().run(1) // [undefined, 1]
   */
  asUnit(): State<S, Unit> {
    return this.map((): Unit => undefined)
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
   * const double = State.get<number>().bind((n) => State.put(n * 2))
   * double.exec(4) // 8
   */
  bind<B>(f: (a: A) => State<S, B>): State<S, B> {
    return new State<S, B>(BIND, this, f)
  }

  /**
   * Flatten a `State` that produces a `State` into one step: the state
   * threads through the outer step, then the inner one.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like the
   * other monads' `sequence`, because a method can't require its value to be
   * a `State` itself without a `this` parameter. `State.join(m)` is the same as
   * `m.bind((inner) => inner)`.
   *
   * A throw from either layer is thrown from `run()`, `eval()` or `exec()`.
   *
   * @typeParam S - The state type of both layers.
   * @typeParam A - The inner value type.
   * @param nested - The `State` that produces a `State`.
   * @returns A `State` that runs the outer step, then the inner one.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * const nested = State.modify<number>((n) => n + 1).map(() =>
   *   State.modify<number>((n) => n * 10)
   * )
   * State.join(nested).exec(1) // 20
   */
  static join<S, A>(nested: State<S, State<S, A>>): State<S, A> {
    return nested.bind((inner) => inner)
  }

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
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of a `State`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.gets<number, boolean>((n) => n > 0).run(2) // [true, 2]
   */
  run(initial: S): StatePair<S, A> {
    const continuations: State<S, unknown>[] = []
    let current: State<S, unknown> = this
    let state = initial
    for (;;) {
      // Descend to the first step, saving each step that follows it.
      while (current.tag >= MAP) {
        continuations.push(current)
        current = current.a as State<S, unknown>
      }
      let value: unknown
      switch (current.tag) {
        case PURE:
          value = current.a
          break
        case GET:
          value = state
          break
        case PUT:
          state = current.a as S
          value = undefined
          break
        case MODIFY:
          state = (current.a as (s: S) => S)(state)
          value = undefined
          break
        default:
          value = (current.a as (s: S) => unknown)(state)
      }
      // Apply the saved steps until a bind gives a new State to descend into.
      for (;;) {
        const step = continuations.pop()
        if (step === undefined) return [value as A, state]
        if (step.tag === MAP) {
          value = (step.b as (a: unknown) => unknown)(value)
        } else {
          const next = (step.b as (a: unknown) => unknown)(value)
          if (!(next instanceof State)) {
            throw new TypeError('State#bind: f must return a State')
          }
          current = next
          break
        }
      }
    }
  }

  /**
   * Run the computation from an initial state and return only the value.
   *
   * Haskell's `evalState`.
   *
   * @param initial - The state to start from.
   * @returns The value the computation yields; the final state is dropped.
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of a `State`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.gets<string[], number>((xs) => xs.length).eval(['a', 'b']) // 2
   */
  eval(initial: S): A {
    return this.run(initial)[0]
  }

  /**
   * Run the computation from an initial state and return only the final
   * state.
   *
   * Haskell's `execState`.
   *
   * @param initial - The state to start from.
   * @returns The final state; the value is dropped.
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of a `State`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.modify<number>((n) => n * 10).exec(3) // 30
   */
  exec(initial: S): S {
    return this.run(initial)[1]
  }

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Return a function that runs the computation from a given state, for
   * callers that want to run it later or pass it where a plain function is
   * expected.
   *
   * Haskell's `runState` used unapplied, as a function `s -> (a, s)`.
   *
   * @returns A function from an initial state to `[result, finalState]`.
   * @throws TypeError When a `bind` step returns a monad of another kind
   *   instead of a `State`. The types rule this out; only an untyped
   *   `Do.run`/`Do.with` or a cast can reach it.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * const step = State.modify<number>((n) => n + 1).toFunction()
   * step(0) // [undefined, 1]
   */
  toFunction(): (state: S) => StatePair<S, A> {
    return (state: S) => this.run(state)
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
    return new State<S, S>(GET)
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
    return new State<S, void>(PUT, newState)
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
    return new State<S, void>(MODIFY, f)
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
    return new State<S, A>(GETS, f)
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Build a `State` from a `do` block: Haskell's `do` notation, with
   * `x <- m` written `const x = yield* m`.
   *
   * Each `yield* m` runs `m` against the state the previous step left and
   * binds its value, typed with no annotation. The state type `S` is inferred
   * from the States the block yields, and every one must share it. Nothing in
   * the block runs until `run()`, `eval()` or `exec()`, and every run starts
   * the block afresh. A throw in the block is thrown from that call. A plain
   * `yield` (without `*`) binds `unknown`; use `yield*`.
   *
   * @typeParam S - The state type; inferred from the yielded States.
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s States and returns the
   *   result.
   * @returns A State that runs the block and yields what it returns.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * const counter = State.do(function* () {
   *   yield* State.modify<number>((n) => n + 1)
   *   const count = yield* State.get<number>() // number
   *   return `count: ${count}`
   * }) // State<number, string>
   *
   * counter.run(1) // ['count: 2', 2]
   */
  static do<S, A>(
    block: () => Generator<State<S, unknown>, A, unknown>
  ): State<S, A> {
    return Do.run(State.of, block) as State<S, A>
  }

  /**
   * Let `yield*` bind this State inside a `do` block: yields this State and
   * returns the value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...state]` is a one-element
   * array holding this State itself, and does not run it.
   *
   * @returns A generator that yields this State once.
   * @example
   * import { State } from '@b-jones-rfd/func-help'
   *
   * State.do(function* () {
   *   const n = yield* State.get<number>() // calls this method
   *   return n * 2
   * }).eval(3) // 6
   */
  *[Symbol.iterator](): Generator<this, A, unknown> {
    return (yield this) as A
  }
}
