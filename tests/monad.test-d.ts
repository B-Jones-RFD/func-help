import { describe, it, expectTypeOf } from 'vitest'
import {
  AsyncIO,
  Either,
  Except,
  IO,
  Reader,
  State,
  type Monad,
} from '../src/index.js'
// @ts-expect-error StateT was removed in 0.7.0
import { StateT } from '../src/index.js'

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
    // @ts-expect-error Reader has bind, never flatMap
    void Reader.of<number, number>(1).flatMap
  })

  it('has no State.return', () => {
    // @ts-expect-error State.return was removed in 0.6.0; use State.of
    void State.return
  })

  it('has no IO.fromPromise', () => {
    // @ts-expect-error IO.fromPromise was removed in 0.7.0; use AsyncIO.from
    void IO.fromPromise
  })

  it('has no isError on Except', () => {
    // @ts-expect-error isError was removed in 0.8.0; use isFailed
    void Except.of(1).isError
  })

  it('has no toFunction on State', () => {
    // @ts-expect-error toFunction was removed in 0.8.0; use (s) => state.run(s)
    void State.of<number, number>(1).toFunction
  })
})
