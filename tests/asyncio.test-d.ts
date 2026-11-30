import { describe, it, expectTypeOf } from 'vitest'
import { AsyncIO, IO } from '../src/index.js'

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

  it('should type bind as the AsyncIO the function returns', () => {
    const io = AsyncIO.of(1).bind((n) => AsyncIO.of(n > 0))
    expectTypeOf(io).toEqualTypeOf<AsyncIO<boolean>>()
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

describe('AsyncIO.do', () => {
  it('types each yield* binding and returns an AsyncIO', () => {
    const greeting = AsyncIO.do(function* () {
      const id = yield* AsyncIO.of(7)
      expectTypeOf(id).toEqualTypeOf<number>()
      const name = yield* AsyncIO.from(() => Promise.resolve('Ada'))
      expectTypeOf(name).toEqualTypeOf<string>()
      return `${name} ${id}`
    })
    expectTypeOf(greeting).toEqualTypeOf<AsyncIO<string>>()
  })

  it('rejects a block that yields an IO', () => {
    function* mixed() {
      const n = yield* IO.of(1)
      return n
    }
    // @ts-expect-error an AsyncIO.do block may only yield AsyncIOs
    AsyncIO.do(mixed)
  })
})
