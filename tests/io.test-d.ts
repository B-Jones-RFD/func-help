import { describe, it, expectTypeOf } from 'vitest'
import { AsyncIO, type Except, IO } from '../src/index.js'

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

  it('should type bind by the IO that f returns', () => {
    const io = IO.of(1).bind((n) => IO.of(n > 0))
    expectTypeOf(io).toEqualTypeOf<IO<boolean>>()
  })

  it('should reject a bind f that does not return an IO', () => {
    // @ts-expect-error f must return an IO
    IO.of(1).bind((n) => n)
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

  it('should type attempt as an IO of an Except', () => {
    expectTypeOf(IO.of(1).attempt()).toEqualTypeOf<IO<Except<number>>>()
  })
})

describe('IO.do', () => {
  it('types each yield* binding and returns an IO', () => {
    const sum = IO.do(function* () {
      const a = yield* IO.of(1)
      expectTypeOf(a).toEqualTypeOf<number>()
      const b = yield* IO.from(() => 'x')
      expectTypeOf(b).toEqualTypeOf<string>()
      return a + b.length
    })
    expectTypeOf(sum).toEqualTypeOf<IO<number>>()
  })

  it('rejects a block that yields an AsyncIO', () => {
    function* mixed() {
      const n = yield* AsyncIO.of(1)
      return n
    }
    // @ts-expect-error an IO.do block may only yield IOs
    IO.do(mixed)
  })

  it('binds unknown for a plain yield', () => {
    IO.do(function* () {
      const n = yield IO.of(1)
      expectTypeOf(n).toEqualTypeOf<unknown>()
      return n
    })
  })
})

describe('IO.do with attempt', () => {
  it('binds the Except that attempt produces', () => {
    const prog = IO.do(function* () {
      const result = yield* IO.of(1).attempt()
      expectTypeOf(result).toEqualTypeOf<Except<number>>()
      return result
    })
    expectTypeOf(prog).toEqualTypeOf<IO<Except<number>>>()
  })
})
