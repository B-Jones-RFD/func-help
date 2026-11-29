import { describe, it, expectTypeOf } from 'vitest'
import { Do, IO } from '../src/index.js'
import type { Monad } from '../src/index.js'

describe('Do.run', () => {
  it('types the block as a Monad of the generator return type', () => {
    expectTypeOf(
      Do.run(IO.of, function* () {
        return 1
      })
    ).toEqualTypeOf<Monad<number>>()
  })
})

describe('Do.with', () => {
  it('returns a generic runner over the given monad', () => {
    const DoIO = Do.with(IO.of)

    expectTypeOf(DoIO).toEqualTypeOf<
      <A>(gen: () => Generator<Monad<any>, A, any>) => Monad<A>
    >()
  })

  it('types each block as a Monad of its generator return type', () => {
    const DoIO = Do.with(IO.of)

    expectTypeOf(
      DoIO(function* () {
        return 'a'
      })
    ).toEqualTypeOf<Monad<string>>()
    expectTypeOf(
      DoIO(function* () {
        const n: number = yield IO.of(1)
        return n > 0
      })
    ).toEqualTypeOf<Monad<boolean>>()
  })
})
