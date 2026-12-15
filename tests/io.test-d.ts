import { describe, it, expectTypeOf } from 'vitest'
import {
  AsyncIO,
  type Effect,
  type Except,
  IO,
  type Unit,
} from '../src/index.js'

describe('IO types', () => {
  it('should type of by its value', () => {
    expectTypeOf(IO.of(1)).toEqualTypeOf<IO<number>>()
    expectTypeOf(IO.of('a' as const)).toEqualTypeOf<IO<'a'>>()
  })

  it('should type from by what the effect returns', () => {
    expectTypeOf(IO.from(() => 'a')).toEqualTypeOf<IO<string>>()
    expectTypeOf(IO.from(() => undefined)).toEqualTypeOf<IO<undefined>>()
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

describe('Effect', () => {
  it('should be the thunk IO.from takes', () => {
    expectTypeOf<Effect<number>>().toEqualTypeOf<() => number>()
    const effect: Effect<number> = () => 1
    expectTypeOf(IO.from(effect)).toEqualTypeOf<IO<number>>()
  })
})

describe('IO variance', () => {
  it('should be covariant in the value', () => {
    const literal = IO.of('a' as const)
    const widened: IO<string> = literal
    expectTypeOf(widened).toEqualTypeOf<IO<string>>()
  })

  it('should reject a wider value where a narrower one is expected', () => {
    const wide = IO.of<string>('a')
    // @ts-expect-error an IO<string> may produce something other than 'a'
    const narrow: IO<'a'> = wide
    void narrow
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

describe('IO.sequence and IO.traverse', () => {
  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(IO.sequence([IO.of(1), IO.of('a')])).toEqualTypeOf<
      IO<[number, string]>
    >()
    expectTypeOf(IO.sequence([IO.of(1), IO.of('a')] as const)).toEqualTypeOf<
      IO<[number, string]>
    >()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: IO<number>[] = []
    expectTypeOf(IO.sequence(items)).toEqualTypeOf<IO<number[]>>()
    const frozen: readonly IO<number>[] = []
    expectTypeOf(IO.sequence(frozen)).toEqualTypeOf<IO<number[]>>()
  })

  it('should type traverse as an IO of an array', () => {
    const io = IO.traverse(['1'], (s, i) => {
      expectTypeOf(s).toEqualTypeOf<string>()
      expectTypeOf(i).toEqualTypeOf<number>()
      return IO.of(Number(s))
    })
    expectTypeOf(io).toEqualTypeOf<IO<number[]>>()
  })

  it('should reject an array holding something other than an IO', () => {
    // @ts-expect-error every item must be an IO
    IO.sequence([AsyncIO.of(1)])
  })

  it('should infer an inline failure on its own, not from the parameter', () => {
    expectTypeOf(
      IO.sequence([IO.of(1), IO.failed(new Error('x'))])
    ).toEqualTypeOf<IO<[number, never]>>()
  })

  it('should give IO<[]> for an empty tuple', () => {
    expectTypeOf(IO.sequence([])).toEqualTypeOf<IO<[]>>()
  })

  it('should accept the array of a generic function', () => {
    const all = <A>(items: readonly IO<A>[]): IO<A[]> => IO.sequence(items)
    expectTypeOf(all([IO.of(1)])).toEqualTypeOf<IO<number[]>>()
  })

  it('should fit an inline failure to a declared result type', () => {
    const e = new Error('x')
    const tuple: IO<[number, string]> = IO.sequence([IO.of(1), IO.failed(e)])
    const array: IO<number[]> = IO.sequence([IO.of(1), IO.failed(e)])
    const declared = (): IO<[number, string]> =>
      IO.sequence([IO.of(1), IO.failed(e)])
    expectTypeOf(tuple).toEqualTypeOf<IO<[number, string]>>()
    expectTypeOf(array).toEqualTypeOf<IO<number[]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<IO<[number, string]>>()
  })
})

describe('IO helper types', () => {
  const e = new Error('boom')

  it('should type fromExcept by the ok value', () => {
    expectTypeOf(IO.fromExcept({} as Except<number>)).toEqualTypeOf<
      IO<number>
    >()
  })

  it('should type failed as IO<never>, assignable to any IO', () => {
    const failed = IO.failed(e)
    expectTypeOf(failed).toEqualTypeOf<IO<never>>()
    const asNumber: IO<number> = failed
    void asNumber
    expectTypeOf(IO.failed<number>(e)).toEqualTypeOf<IO<number>>()
  })

  it('should type join as the inner IO', () => {
    expectTypeOf(IO.join(IO.of(IO.of(1)))).toEqualTypeOf<IO<number>>()
    // @ts-expect-error the value must itself be an IO
    IO.join(IO.of(1))
  })

  it('should type as by its value, widened by an explicit type argument', () => {
    expectTypeOf(IO.of(1).as('x')).toEqualTypeOf<IO<string>>()
    expectTypeOf(IO.of(1).as('x')).toEqualTypeOf(IO.of(1).map(() => 'x'))
    expectTypeOf(IO.of(1).as<string | undefined>('x')).toEqualTypeOf<
      IO<string | undefined>
    >()
  })

  it('should type asUnit as IO<Unit>', () => {
    expectTypeOf(IO.of(1).asUnit()).toEqualTypeOf<IO<Unit>>()
  })

  it('should bind the value type of failed and as in IO.do', () => {
    IO.do(function* () {
      const n = yield* IO.failed<number>(e)
      expectTypeOf(n).toEqualTypeOf<number>()
      const s = yield* IO.of(1).as('x')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })
})
