import { describe, it, expectTypeOf } from 'vitest'
import {
  AsyncIO,
  Either,
  Except,
  IO,
  Reader,
  State,
  StateT,
  type Monad,
} from '../src/index.js'

const ofEither = <T>(t: T): Monad<T> => Either.of(t)

describe('Monad', () => {
  it('declares map and bind only', () => {
    expectTypeOf<keyof Monad<number>>().toEqualTypeOf<'map' | 'bind'>()
  })
})

describe('removed names', () => {
  it('has no flatMap on any type', () => {
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void Either.of(1).flatMap
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void Except.of(1).flatMap
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void IO.of(1).flatMap
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void AsyncIO.of(1).flatMap
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void State.of<number, number>(1).flatMap
    // @ts-expect-error flatMap was removed in 0.6.0; use bind
    void StateT.of<number, number>(1, ofEither).flatMap
    // @ts-expect-error Reader has bind, never flatMap
    void Reader.of<number, number>(1).flatMap
  })

  it('has no State.return', () => {
    // @ts-expect-error State.return was removed in 0.6.0; use State.of
    void State.return
  })
})
