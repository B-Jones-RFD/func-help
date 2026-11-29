import { describe, it, expectTypeOf } from 'vitest'
import { AsyncIO } from '../src/index.js'

describe('AsyncIO types', () => {
  it('should type of as an AsyncIO of the value', () => {
    expectTypeOf(AsyncIO.of(1)).toEqualTypeOf<AsyncIO<number>>()
  })

  it('should type from as an AsyncIO of what the effect resolves to', () => {
    expectTypeOf(AsyncIO.from(async () => 'a')).toEqualTypeOf<AsyncIO<string>>()
  })

  it('should type map as an AsyncIO of what the mapper returns', () => {
    expectTypeOf(AsyncIO.of(1).map((n) => String(n))).toEqualTypeOf<
      AsyncIO<string>
    >()
  })

  it('should type flatMap as the AsyncIO the function returns', () => {
    const io = AsyncIO.of(1).flatMap((n) => AsyncIO.of(n > 0))
    expectTypeOf(io).toEqualTypeOf<AsyncIO<boolean>>()
  })

  it('should type bind as flatMap', () => {
    const io = AsyncIO.of(1).bind((n) => AsyncIO.of(String(n)))
    expectTypeOf(io).toEqualTypeOf<AsyncIO<string>>()
  })

  it('should keep the value type through tap', () => {
    expectTypeOf(AsyncIO.of(1).tap(() => undefined)).toEqualTypeOf<
      AsyncIO<number>
    >()
  })

  it('should type run as a promise of the value', () => {
    expectTypeOf(AsyncIO.of(1).run).returns.toEqualTypeOf<Promise<number>>()
  })
})
