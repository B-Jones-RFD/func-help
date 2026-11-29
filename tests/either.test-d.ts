import { describe, it, expectTypeOf } from 'vitest'
import { Either } from '../src/index.js'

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

  it('should type flatMap with the new Right type', () => {
    expectTypeOf(
      e.flatMap((n) => Either.right<boolean, string>(n > 0))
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
})
