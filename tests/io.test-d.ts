import { describe, it, expectTypeOf } from 'vitest'
import { IO } from '../src/index.js'

describe('IO types', () => {
  it('should type of by its value', () => {
    expectTypeOf(IO.of(1)).toEqualTypeOf<IO<number>>()
    expectTypeOf(IO.of('a' as const)).toEqualTypeOf<IO<'a'>>()
  })

  it('should type from by what the effect returns', () => {
    expectTypeOf(IO.from(() => 'a')).toEqualTypeOf<IO<string>>()
    expectTypeOf(IO.from(() => undefined)).toEqualTypeOf<IO<undefined>>()
  })

  it('should type fromPromise as an IO of a promise', () => {
    const io = IO.fromPromise(() => Promise.resolve(1))
    expectTypeOf(io).toEqualTypeOf<IO<Promise<number>>>()
    expectTypeOf(io.run()).toEqualTypeOf<Promise<number>>()
  })

  it('should type map by what f returns', () => {
    const io = IO.of(1).map((n) => String(n))
    expectTypeOf(io).toEqualTypeOf<IO<string>>()
  })

  it('should give map f the current value type', () => {
    IO.of(1).map((n) => {
      expectTypeOf(n).toEqualTypeOf<number>()
      return n
    })
  })

  it('should type flatMap by the IO that f returns', () => {
    const io = IO.of(1).flatMap((n) => IO.of(n > 0))
    expectTypeOf(io).toEqualTypeOf<IO<boolean>>()
  })

  it('should reject a flatMap f that does not return an IO', () => {
    // @ts-expect-error f must return an IO
    IO.of(1).flatMap((n) => n)
  })

  it('should type bind as flatMap', () => {
    const io = IO.of(1).bind((n) => IO.of(String(n)))
    expectTypeOf(io).toEqualTypeOf<IO<string>>()
  })

  it('should keep the value type through tap', () => {
    const io = IO.of('a').tap((s) => {
      expectTypeOf(s).toEqualTypeOf<string>()
    })
    expectTypeOf(io).toEqualTypeOf<IO<string>>()
  })

  it('should type run as the value type', () => {
    expectTypeOf(IO.of(1).run()).toEqualTypeOf<number>()
  })
})
