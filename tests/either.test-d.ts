import { describe, it, expectTypeOf } from 'vitest'
import { Either, Except } from '../src/index.js'

describe('Either.tryCatch', () => {
  it('should type the Left as unknown without onError', () => {
    const result = Either.tryCatch(() => 1)
    expectTypeOf(result).toEqualTypeOf<Either<unknown, number>>()
  })

  it('should type the Left as what onError returns', () => {
    const result = Either.tryCatch(
      () => 1,
      (e) => String(e)
    )
    expectTypeOf(result).toEqualTypeOf<Either<string, number>>()
  })
})

describe('Either constructors', () => {
  it('should type left with a never Right by default', () => {
    expectTypeOf(Either.left('e')).toEqualTypeOf<Either<string, never>>()
  })

  it('should type right with a never Left by default', () => {
    expectTypeOf(Either.right(1)).toEqualTypeOf<Either<never, number>>()
  })

  it('should type of as Either<never, R>', () => {
    expectTypeOf(Either.of(1)).toEqualTypeOf<Either<never, number>>()
  })

  it('should strip null and undefined from fromNullable', () => {
    const value = 1 as number | null | undefined
    const result = Either.fromNullable(value, () => 'missing')
    expectTypeOf(result).toEqualTypeOf<Either<string, number>>()
  })
})

describe('Either operations', () => {
  const e = Either.right<number, string>(1)

  it('should type map with the new Right type', () => {
    expectTypeOf(e.map((n) => String(n))).toEqualTypeOf<
      Either<string, string>
    >()
  })

  it('should type bind with the new Right type', () => {
    expectTypeOf(
      e.bind((n) => Either.right<boolean, string>(n > 0))
    ).toEqualTypeOf<Either<string, boolean>>()
  })

  it('should type fold as the handlers return type', () => {
    expectTypeOf(
      e.fold(
        (l) => l.length,
        (r) => r * 2
      )
    ).toEqualTypeOf<number>()
  })

  it('should type getOrElse as the Right type', () => {
    expectTypeOf(e.getOrElse((l) => l.length)).toEqualTypeOf<number>()
  })

  it('should type swap as Either<R, L>', () => {
    expectTypeOf(e.swap()).toEqualTypeOf<Either<number, string>>()
  })

  it('should type match as the union of the handlers return types', () => {
    const result = e.match({
      left: (l: string) => l.length,
      right: (r: number) => String(r),
    })
    expectTypeOf(result).toEqualTypeOf<number | string>()
  })

  it('should type tap as the same Either', () => {
    expectTypeOf(e.tap(() => {})).toEqualTypeOf<Either<string, number>>()
  })
})

describe('Either failure side', () => {
  const e = Either.right<number, string>(1)

  it('should type mapLeft with the new Left type', () => {
    expectTypeOf(e.mapLeft((l) => l.length)).toEqualTypeOf<
      Either<number, number>
    >()
  })

  it('should type bimap with both new types', () => {
    expectTypeOf(
      e.bimap(
        (l) => new Error(l),
        (r) => r > 0
      )
    ).toEqualTypeOf<Either<Error, boolean>>()
  })

  it('should type catchError with the Left type the handler returns', () => {
    expectTypeOf(
      e.catchError((l) => Either.left<Error, number>(new Error(l)))
    ).toEqualTypeOf<Either<Error, number>>()
  })

  it('should reject a catchError handler that changes the Right type', () => {
    const handler = () => Either.right<string, string>('x')
    // @ts-expect-error the handler must keep the Right type (number)
    e.catchError(handler)
  })
})

describe('Either.do', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }
  const parsePort = (s: string): Either<string, number> =>
    Either.right(Number(s))
  const lookupHost = (port: number): Either<HostError, string> =>
    Either.right(`host-${port}`)

  it('types each yield* binding with no annotation', () => {
    Either.do(function* () {
      const port = yield* parsePort('80')
      expectTypeOf(port).toEqualTypeOf<number>()
      const host = yield* lookupHost(port)
      expectTypeOf(host).toEqualTypeOf<string>()
      return host
    })
  })

  it('returns an Either whose Left is the union of the yielded Lefts', () => {
    const address = Either.do(function* () {
      const port = yield* parsePort('80')
      const host = yield* lookupHost(port)
      return `${host}:${port}`
    })
    expectTypeOf(address).toEqualTypeOf<Either<string | HostError, string>>()
  })

  it('rejects a block that yields a monad other than Either', () => {
    function* mixed() {
      const n = yield* Except.ok(1)
      return n
    }
    // @ts-expect-error an Either.do block may only yield Eithers
    Either.do(mixed)
  })

  it('binds unknown for a plain yield', () => {
    Either.do(function* () {
      const n = yield Either.right<number, string>(1)
      expectTypeOf(n).toEqualTypeOf<unknown>()
      return n
    })
  })
})

describe('Either.do with the failure-side helpers', () => {
  it('binds the Right of mapLeft and takes its Left type', () => {
    const parsePort = (s: string): Either<string, number> =>
      Either.right(Number(s))
    const result = Either.do(function* () {
      const p = yield* parsePort('80').mapLeft((m) => new Error(m))
      expectTypeOf(p).toEqualTypeOf<number>()
      return String(p)
    })
    expectTypeOf(result).toEqualTypeOf<Either<Error, string>>()
  })
})
