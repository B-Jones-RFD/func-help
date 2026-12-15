import { describe, it, expectTypeOf } from 'vitest'
import {
  type AsyncEffect,
  AsyncIO,
  Except,
  IO,
  type Unit,
} from '../src/index.js'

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

  it('should type fromIO and fromExcept as an AsyncIO of the value', () => {
    expectTypeOf(AsyncIO.fromIO(IO.of(1))).toEqualTypeOf<AsyncIO<number>>()
    expectTypeOf(AsyncIO.fromExcept(Except.ok(1))).toEqualTypeOf<
      AsyncIO<number>
    >()
  })

  it('should type attempt as an AsyncIO of an Except', () => {
    expectTypeOf(AsyncIO.of(1).attempt()).toEqualTypeOf<
      AsyncIO<Except<number>>
    >()
  })

  it('should type run as a promise of the value', () => {
    expectTypeOf(AsyncIO.of(1).run).returns.toEqualTypeOf<Promise<number>>()
  })
})

describe('AsyncEffect', () => {
  it('should be the thunk AsyncIO.from takes', () => {
    expectTypeOf<AsyncEffect<number>>().toEqualTypeOf<() => Promise<number>>()
    const effect: AsyncEffect<number> = () => Promise.resolve(1)
    expectTypeOf(AsyncIO.from(effect)).toEqualTypeOf<AsyncIO<number>>()
  })
})

describe('AsyncIO variance', () => {
  it('should be covariant in the value', () => {
    const literal = AsyncIO.of('a' as const)
    const widened: AsyncIO<string> = literal
    expectTypeOf(widened).toEqualTypeOf<AsyncIO<string>>()
  })

  it('should reject a wider value where a narrower one is expected', () => {
    const wide = AsyncIO.of<string>('a')
    // @ts-expect-error an AsyncIO<string> may resolve to something other than 'a'
    const narrow: AsyncIO<'a'> = wide
    void narrow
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

describe('AsyncIO.do with fromIO and fromExcept', () => {
  it('binds the values of a lifted IO and a lifted Except', () => {
    const prog = AsyncIO.do(function* () {
      const a = yield* AsyncIO.fromIO(IO.of(1))
      expectTypeOf(a).toEqualTypeOf<number>()
      const b = yield* AsyncIO.fromExcept(Except.ok('x'))
      expectTypeOf(b).toEqualTypeOf<string>()
      return `${a}${b}`
    })
    expectTypeOf(prog).toEqualTypeOf<AsyncIO<string>>()
  })
})

describe('AsyncIO.sequence and AsyncIO.traverse', () => {
  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(
      AsyncIO.sequence([AsyncIO.of(1), AsyncIO.of('a')])
    ).toEqualTypeOf<AsyncIO<[number, string]>>()
    expectTypeOf(
      AsyncIO.sequence([AsyncIO.of(1), AsyncIO.of('a')] as const)
    ).toEqualTypeOf<AsyncIO<[number, string]>>()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: AsyncIO<number>[] = []
    expectTypeOf(AsyncIO.sequence(items)).toEqualTypeOf<AsyncIO<number[]>>()
    const frozen: readonly AsyncIO<number>[] = []
    expectTypeOf(AsyncIO.sequence(frozen)).toEqualTypeOf<AsyncIO<number[]>>()
  })

  it('should type traverse as an AsyncIO of an array', () => {
    const io = AsyncIO.traverse(['1'], (s, i) => {
      expectTypeOf(s).toEqualTypeOf<string>()
      expectTypeOf(i).toEqualTypeOf<number>()
      return AsyncIO.of(Number(s))
    })
    expectTypeOf(io).toEqualTypeOf<AsyncIO<number[]>>()
  })

  it('should reject an array holding something other than an AsyncIO', () => {
    // @ts-expect-error every item must be an AsyncIO
    AsyncIO.sequence([IO.of(1)])
  })

  it('should infer an inline failure on its own, not from the parameter', () => {
    expectTypeOf(
      AsyncIO.sequence([AsyncIO.of(1), AsyncIO.failed(new Error('x'))])
    ).toEqualTypeOf<AsyncIO<[number, never]>>()
  })

  it('should give AsyncIO<[]> for an empty tuple', () => {
    expectTypeOf(AsyncIO.sequence([])).toEqualTypeOf<AsyncIO<[]>>()
  })

  it('should accept the array of a generic function', () => {
    const all = <A>(items: readonly AsyncIO<A>[]): AsyncIO<A[]> =>
      AsyncIO.sequence(items)
    expectTypeOf(all([AsyncIO.of(1)])).toEqualTypeOf<AsyncIO<number[]>>()
  })

  it('should fit an inline failure to a declared result type', () => {
    const e = new Error('x')
    const tuple: AsyncIO<[number, string]> = AsyncIO.sequence([
      AsyncIO.of(1),
      AsyncIO.failed(e),
    ])
    const array: AsyncIO<number[]> = AsyncIO.sequence([
      AsyncIO.of(1),
      AsyncIO.failed(e),
    ])
    const declared = (): AsyncIO<[number, string]> =>
      AsyncIO.sequence([AsyncIO.of(1), AsyncIO.failed(e)])
    expectTypeOf(tuple).toEqualTypeOf<AsyncIO<[number, string]>>()
    expectTypeOf(array).toEqualTypeOf<AsyncIO<number[]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<AsyncIO<[number, string]>>()
  })
})

describe('AsyncIO.concurrently and AsyncIO.mapConcurrently', () => {
  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(
      AsyncIO.concurrently([AsyncIO.of(1), AsyncIO.of('a')])
    ).toEqualTypeOf<AsyncIO<[number, string]>>()
    expectTypeOf(
      AsyncIO.concurrently([AsyncIO.of(1), AsyncIO.of('a')] as const)
    ).toEqualTypeOf<AsyncIO<[number, string]>>()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: AsyncIO<number>[] = []
    expectTypeOf(AsyncIO.concurrently(items)).toEqualTypeOf<AsyncIO<number[]>>()
    const frozen: readonly AsyncIO<number>[] = []
    expectTypeOf(AsyncIO.concurrently(frozen)).toEqualTypeOf<
      AsyncIO<number[]>
    >()
  })

  it('should reject an array holding something other than an AsyncIO', () => {
    // @ts-expect-error every item must be an AsyncIO
    AsyncIO.concurrently([IO.of(1)])
  })

  it('should infer an inline failure on its own, not from the parameter', () => {
    expectTypeOf(
      AsyncIO.concurrently([AsyncIO.of(1), AsyncIO.failed(new Error('x'))])
    ).toEqualTypeOf<AsyncIO<[number, never]>>()
  })

  it('should give AsyncIO<[]> for an empty tuple', () => {
    expectTypeOf(AsyncIO.concurrently([])).toEqualTypeOf<AsyncIO<[]>>()
  })

  it('should accept the array of a generic function', () => {
    const all = <A>(items: readonly AsyncIO<A>[]): AsyncIO<A[]> =>
      AsyncIO.concurrently(items)
    expectTypeOf(all([AsyncIO.of(1)])).toEqualTypeOf<AsyncIO<number[]>>()
  })

  it('should fit an inline failure to a declared result type', () => {
    const e = new Error('x')
    const tuple: AsyncIO<[number, string]> = AsyncIO.concurrently([
      AsyncIO.of(1),
      AsyncIO.failed(e),
    ])
    const array: AsyncIO<number[]> = AsyncIO.concurrently([
      AsyncIO.of(1),
      AsyncIO.failed(e),
    ])
    const declared = (): AsyncIO<[number, string]> =>
      AsyncIO.concurrently([AsyncIO.of(1), AsyncIO.failed(e)])
    expectTypeOf(tuple).toEqualTypeOf<AsyncIO<[number, string]>>()
    expectTypeOf(array).toEqualTypeOf<AsyncIO<number[]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<AsyncIO<[number, string]>>()
  })

  it('should type mapConcurrently as an AsyncIO of an array', () => {
    const io = AsyncIO.mapConcurrently(['1'], (s, i) => {
      expectTypeOf(s).toEqualTypeOf<string>()
      expectTypeOf(i).toEqualTypeOf<number>()
      return AsyncIO.of(Number(s))
    })
    expectTypeOf(io).toEqualTypeOf<AsyncIO<number[]>>()
  })
})

describe('AsyncIO.do with concurrently', () => {
  it('binds the tuple of results', () => {
    const prog = AsyncIO.do(function* () {
      const pair = yield* AsyncIO.concurrently([AsyncIO.of(1), AsyncIO.of('a')])
      expectTypeOf(pair).toEqualTypeOf<[number, string]>()
      return pair[0]
    })
    expectTypeOf(prog).toEqualTypeOf<AsyncIO<number>>()
  })
})

describe('AsyncIO helper types', () => {
  const e = new Error('boom')

  it('should type failed as AsyncIO<never>, assignable to any AsyncIO', () => {
    const failed = AsyncIO.failed(e)
    expectTypeOf(failed).toEqualTypeOf<AsyncIO<never>>()
    const asNumber: AsyncIO<number> = failed
    void asNumber
    expectTypeOf(AsyncIO.failed<number>(e)).toEqualTypeOf<AsyncIO<number>>()
  })

  it('should type join as the inner AsyncIO', () => {
    expectTypeOf(AsyncIO.join(AsyncIO.of(AsyncIO.of(1)))).toEqualTypeOf<
      AsyncIO<number>
    >()
    // @ts-expect-error the value must itself be an AsyncIO
    AsyncIO.join(AsyncIO.of(1))
  })

  it('should type as by its value, widened by an explicit type argument', () => {
    expectTypeOf(AsyncIO.of(1).as('x')).toEqualTypeOf<AsyncIO<string>>()
    expectTypeOf(AsyncIO.of(1).as<string | undefined>('x')).toEqualTypeOf<
      AsyncIO<string | undefined>
    >()
  })

  it('should type asUnit as AsyncIO<Unit>', () => {
    expectTypeOf(AsyncIO.of(1).asUnit()).toEqualTypeOf<AsyncIO<Unit>>()
  })

  it('should bind the value type of failed and as in AsyncIO.do', () => {
    AsyncIO.do(function* () {
      const n = yield* AsyncIO.failed<number>(e)
      expectTypeOf(n).toEqualTypeOf<number>()
      const s = yield* AsyncIO.of(1).as('x')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })
})
