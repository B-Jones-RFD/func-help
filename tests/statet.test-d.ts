import { describe, it, expectTypeOf } from 'vitest'
import { Either, StateT, type Monad, type StatePair } from '../src/index.js'

const ofEither = <T>(t: T): Monad<T> => Either.of(t)

describe('StateT static constructors', () => {
  it('of returns StateT<S, A>', () => {
    expectTypeOf(StateT.of<number, string>('a', ofEither)).toEqualTypeOf<
      StateT<number, string>
    >()
  })

  it('lift returns StateT<S, A>', () => {
    expectTypeOf(
      StateT.lift<number, string>(Either.of('a'), ofEither)
    ).toEqualTypeOf<StateT<number, string>>()
  })

  it('get returns StateT<S, S>', () => {
    expectTypeOf(StateT.get<number>(ofEither)).toEqualTypeOf<
      StateT<number, number>
    >()
  })

  it('put returns StateT<S, void>', () => {
    expectTypeOf(StateT.put<number>(1, ofEither)).toEqualTypeOf<
      StateT<number, void>
    >()
  })

  it('modify returns StateT<S, void>', () => {
    expectTypeOf(StateT.modify<number>((n) => n + 1, ofEither)).toEqualTypeOf<
      StateT<number, void>
    >()
  })

  it('gets infers S and A from f', () => {
    expectTypeOf(StateT.gets((s: number) => String(s), ofEither)).toEqualTypeOf<
      StateT<number, string>
    >()
  })
})

describe('StateT methods', () => {
  const st = StateT.get<number>(ofEither)

  it('map infers the new value type', () => {
    expectTypeOf(st.map((n) => String(n))).toEqualTypeOf<
      StateT<number, string>
    >()
  })

  it('flatMap infers the new value type', () => {
    expectTypeOf(
      st.flatMap((n) => StateT.of<number, boolean>(n > 0, ofEither))
    ).toEqualTypeOf<StateT<number, boolean>>()
  })

  it('bind infers the new value type', () => {
    expectTypeOf(
      st.bind((n) => StateT.of<number, boolean>(n > 0, ofEither))
    ).toEqualTypeOf<StateT<number, boolean>>()
  })

  it('run takes S and returns Monad<StatePair<S, A>>', () => {
    expectTypeOf(st.run).parameter(0).toEqualTypeOf<number>()
    expectTypeOf(st.map(String).run(0)).toEqualTypeOf<
      Monad<StatePair<number, string>>
    >()
  })

  it('eval returns Monad<A>', () => {
    expectTypeOf(st.map(String).eval(0)).toEqualTypeOf<Monad<string>>()
  })

  it('exec returns Monad<S>', () => {
    expectTypeOf(st.map(String).exec(0)).toEqualTypeOf<Monad<number>>()
  })

  it('flatMap rejects a step with a different state type', () => {
    // @ts-expect-error the next step must share the state type
    st.flatMap(() => StateT.of<string, number>(1, ofEither))
  })
})
