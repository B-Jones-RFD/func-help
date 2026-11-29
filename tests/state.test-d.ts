import { describe, it, expectTypeOf } from 'vitest'
import { State } from '../src/index.js'
import type { StatePair } from '../src/index.js'

type S = { count: number }

describe('State constructors', () => {
  it('return and of type the state and value', () => {
    expectTypeOf(State.return<S, string>('a')).toEqualTypeOf<State<S, string>>()
    expectTypeOf(State.of<S, string>('a')).toEqualTypeOf<State<S, string>>()
  })

  it('get yields the state as the value', () => {
    expectTypeOf(State.get<S>()).toEqualTypeOf<State<S, S>>()
  })

  it('put and modify yield void', () => {
    expectTypeOf(State.put<S>({ count: 1 })).toEqualTypeOf<State<S, void>>()
    expectTypeOf(State.put({ count: 1 })).toEqualTypeOf<
      State<{ count: number }, void>
    >()
    expectTypeOf(
      State.modify<S>((s) => ({ count: s.count + 1 }))
    ).toEqualTypeOf<State<S, void>>()
  })

  it('gets infers the value from the projection', () => {
    expectTypeOf(State.gets((s: S) => String(s.count))).toEqualTypeOf<
      State<S, string>
    >()
  })
})

describe('State operations', () => {
  const st = State.of<S, number>(1)

  it('map changes the value type and keeps the state type', () => {
    expectTypeOf(st.map((n) => String(n))).toEqualTypeOf<State<S, string>>()
  })

  it('flatMap and bind take the next State', () => {
    expectTypeOf(st.flatMap((n) => State.of<S, boolean>(n > 0))).toEqualTypeOf<
      State<S, boolean>
    >()
    expectTypeOf(st.bind((n) => State.of<S, boolean>(n > 0))).toEqualTypeOf<
      State<S, boolean>
    >()
  })

  it('run, eval and exec return the pair, the value and the state', () => {
    expectTypeOf(st.run).parameter(0).toEqualTypeOf<S>()
    expectTypeOf(st.run({ count: 0 })).toEqualTypeOf<StatePair<S, number>>()
    expectTypeOf(st.run({ count: 0 })).toEqualTypeOf<[number, S]>()
    expectTypeOf(st.eval({ count: 0 })).toEqualTypeOf<number>()
    expectTypeOf(st.exec({ count: 0 })).toEqualTypeOf<S>()
  })

  it('toFunction returns the state function', () => {
    expectTypeOf(st.toFunction()).toEqualTypeOf<
      (state: S) => StatePair<S, number>
    >()
  })
})
