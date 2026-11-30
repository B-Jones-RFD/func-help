import { describe, it, expectTypeOf } from 'vitest'
import { Either, Except } from '../src/index.js'

describe('Except.match', () => {
  it('should infer the result type from the handlers', () => {
    const result = Except.ok(1).match({
      failed: (e) => e.message,
      ok: (n) => String(n),
    })
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should pass the error to failed and the value to ok', () => {
    Except.ok(1).match({
      failed: (e) => {
        expectTypeOf(e).toEqualTypeOf<Error>()
        return 0
      },
      ok: (n) => {
        expectTypeOf(n).toEqualTypeOf<number>()
        return n
      },
    })
  })

  it('should reject positional handlers', () => {
    Except.ok(1).match(
      (e: Error) => e.message,
      // @ts-expect-error match takes one handlers object, not two functions
      (n: number) => String(n)
    )
  })
})

describe('Except constructors', () => {
  it('should infer the success type for ok and of', () => {
    expectTypeOf(Except.ok(1)).toEqualTypeOf<Except<number>>()
    expectTypeOf(Except.of('a')).toEqualTypeOf<Except<string>>()
  })

  it('should default failed to Except<never>', () => {
    expectTypeOf(Except.failed(new Error('x'))).toEqualTypeOf<Except<never>>()
    expectTypeOf(Except.failed<number>(new Error('x'))).toEqualTypeOf<
      Except<number>
    >()
  })

  it('should strip null and undefined in fromNullable', () => {
    const value = null as string | null | undefined
    expectTypeOf(
      Except.fromNullable(value, () => new Error('missing'))
    ).toEqualTypeOf<Except<string>>()
  })

  it('should infer the success type for tryCatch from the effect', () => {
    expectTypeOf(Except.tryCatch(() => 1)).toEqualTypeOf<Except<number>>()
    expectTypeOf(
      Except.tryCatch(
        () => 'a',
        (e) => new Error(String(e))
      )
    ).toEqualTypeOf<Except<string>>()
  })

  it('should require onError in tryCatch to return an Error', () => {
    Except.tryCatch(
      () => 1,
      // @ts-expect-error onError must return an Error
      () => 'not an error'
    )
  })
})

describe('Except operations', () => {
  const value = Except.ok(1)

  it('should map to Except of the result type', () => {
    expectTypeOf(value.map((n) => String(n))).toEqualTypeOf<Except<string>>()
  })

  it('should bind to Except of the inner type', () => {
    expectTypeOf(value.bind((n) => Except.ok(n > 0))).toEqualTypeOf<
      Except<boolean>
    >()
    expectTypeOf(value.bind((n) => Except.ok(String(n)))).toEqualTypeOf<
      Except<string>
    >()
  })

  it('should fold to the handlers result type', () => {
    expectTypeOf(
      value.fold(
        (e) => e.message,
        (n) => String(n)
      )
    ).toEqualTypeOf<string>()
  })

  it('should getOrElse to the success type', () => {
    expectTypeOf(value.getOrElse(() => 0)).toEqualTypeOf<number>()
  })

  it('should require getOrElse fallback to return the success type', () => {
    // @ts-expect-error fallback must return number
    value.getOrElse(() => 'zero')
  })

  it('should return boolean from isError and isOk', () => {
    expectTypeOf(value.isError()).toEqualTypeOf<boolean>()
    expectTypeOf(value.isOk()).toEqualTypeOf<boolean>()
  })
})

describe('Except.do', () => {
  it('types each yield* binding with no annotation', () => {
    Except.do(function* () {
      const n = yield* Except.ok(1)
      expectTypeOf(n).toEqualTypeOf<number>()
      const s = yield* Except.ok('a')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })

  it('returns an Except of the block result', () => {
    const result = Except.do(function* () {
      const n = yield* Except.ok(1)
      return n > 0
    })
    expectTypeOf(result).toEqualTypeOf<Except<boolean>>()
  })

  it('rejects a block that yields an Either', () => {
    function* mixed() {
      const n = yield* Either.right<number, string>(1)
      return n
    }
    // @ts-expect-error an Except.do block may only yield Excepts
    Except.do(mixed)
  })
})
