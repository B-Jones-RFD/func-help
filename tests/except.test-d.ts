import { describe, it, expectTypeOf } from 'vitest'
import { Either, Except, type Unit } from '../src/index.js'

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

  it('should type match as the union of the handlers return types', () => {
    const result = Except.ok(1).match({
      failed: (e) => e.message,
      ok: (n) => n,
    })
    expectTypeOf(result).toEqualTypeOf<string | number>()
  })

  it('should let match name one type for both handlers', () => {
    const result = Except.ok(1).match<string>({
      failed: (e) => e.message,
      ok: (n) => String(n),
    })
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should reject a handler that does not return the named type', () => {
    const handlers = { failed: (e: Error) => e.message, ok: (n: number) => n }
    // @ts-expect-error ok returns a number, not the named string
    Except.ok(1).match<string>(handlers)
  })

  it('should keep both types when the handlers return Excepts', () => {
    const result = Except.ok(1).match({
      failed: (e) => Except.failed(e),
      ok: (n) => Except.ok(n),
    })
    expectTypeOf(result).toEqualTypeOf<Except<never> | Except<number>>()
    expectTypeOf(result).toExtend<Except<number>>()

    const named = Except.ok(1).match<Except<number>>({
      failed: (e) => Except.failed(e),
      ok: (n) => Except.ok(n),
    })
    expectTypeOf(named).toEqualTypeOf<Except<number>>()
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

  it('should type fromEither as Except of the Right type', () => {
    expectTypeOf(
      Except.fromEither(Either.right<Error, number>(1))
    ).toEqualTypeOf<Except<number>>()
  })

  it('should accept an Error subtype or never as the Left in fromEither', () => {
    expectTypeOf(
      Except.fromEither(Either.left<TypeError, number>(new TypeError('x')))
    ).toEqualTypeOf<Except<number>>()
    expectTypeOf(Except.fromEither(Either.of(1))).toEqualTypeOf<
      Except<number>
    >()
  })

  it('should reject fromEither of a non-Error Left', () => {
    const either = Either.left<string, number>('bad')
    // @ts-expect-error the Left must be an Error
    Except.fromEither(either)
  })

  it('should require onError in tryCatch to return an Error', () => {
    Except.tryCatch(
      () => 1,
      // @ts-expect-error onError must return an Error
      () => 'not an error'
    )
  })
})

describe('Except variance', () => {
  it('should be covariant in the value', () => {
    const literal = Except.ok<'a'>('a')
    const widened: Except<string> = literal
    expectTypeOf(widened).toEqualTypeOf<Except<string>>()
  })

  it('should reject a wider value where a narrower one is expected', () => {
    const wide = Except.ok<string>('a')
    // @ts-expect-error an Except<string> may hold something other than 'a'
    const narrow: Except<'a'> = wide
    void narrow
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

  it('should return boolean from isFailed and isOk', () => {
    expectTypeOf(value.isFailed()).toEqualTypeOf<boolean>()
    expectTypeOf(value.isOk()).toEqualTypeOf<boolean>()
  })

  it('should keep the Except type through tap, mapError and catchError', () => {
    expectTypeOf(value.tap(() => {})).toEqualTypeOf<Except<number>>()
    expectTypeOf(value.mapError((e) => e)).toEqualTypeOf<Except<number>>()
    expectTypeOf(value.catchError(() => Except.ok(0))).toEqualTypeOf<
      Except<number>
    >()
  })

  it('should require mapError to return an Error', () => {
    // @ts-expect-error mapError must return an Error
    value.mapError(() => 'not an error')
  })

  it('should reject a catchError handler that changes the value type', () => {
    const handler = () => Except.ok('zero')
    // @ts-expect-error the handler must keep the value type (number)
    value.catchError(handler)
  })

  it('should type toEither as Either<Error, A>', () => {
    expectTypeOf(value.toEither()).toEqualTypeOf<Either<Error, number>>()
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
      const n = yield* Either.right<string, number>(1)
      return n
    }
    // @ts-expect-error an Except.do block may only yield Excepts
    Except.do(mixed)
  })
})

describe('Except.sequence and Except.traverse', () => {
  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(Except.sequence([Except.ok(1), Except.ok('a')])).toEqualTypeOf<
      Except<[number, string]>
    >()
    expectTypeOf(
      Except.sequence([Except.ok(1), Except.ok('a')] as const)
    ).toEqualTypeOf<Except<[number, string]>>()
  })

  it('should infer an inline failure on its own, not from the parameter', () => {
    expectTypeOf(
      Except.sequence([Except.ok(1), Except.failed(new Error('x'))])
    ).toEqualTypeOf<Except<[number, never]>>()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: Except<number>[] = []
    expectTypeOf(Except.sequence(items)).toEqualTypeOf<Except<number[]>>()
    const frozen: readonly Except<number>[] = []
    expectTypeOf(Except.sequence(frozen)).toEqualTypeOf<Except<number[]>>()
  })

  it('should give Except<[]> for an empty tuple', () => {
    expectTypeOf(Except.sequence([])).toEqualTypeOf<Except<[]>>()
  })

  it('should type traverse as an Except of an array', () => {
    const result = Except.traverse(['1'], (s, i) => {
      expectTypeOf(s).toEqualTypeOf<string>()
      expectTypeOf(i).toEqualTypeOf<number>()
      return Except.ok(Number(s))
    })
    expectTypeOf(result).toEqualTypeOf<Except<number[]>>()
  })

  it('should reject an array holding something other than an Except', () => {
    // @ts-expect-error every item must be an Except
    Except.sequence([Either.right(1)])
  })

  it('should fit an inline failure to a declared result type', () => {
    const e = new Error('x')
    const tuple: Except<[number, string]> = Except.sequence([
      Except.ok(1),
      Except.failed(e),
    ])
    const array: Except<number[]> = Except.sequence([
      Except.ok(1),
      Except.failed(e),
    ])
    const declared = (): Except<[number, string]> =>
      Except.sequence([Except.ok(1), Except.failed(e)])
    expectTypeOf(tuple).toEqualTypeOf<Except<[number, string]>>()
    expectTypeOf(array).toEqualTypeOf<Except<number[]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<Except<[number, string]>>()
  })

  it('should keep an optional item optional', () => {
    const items: [Except<number>, Except<string>?] = [Except.ok(1)]
    expectTypeOf(Except.sequence(items)).toEqualTypeOf<
      Except<[number, string?]>
    >()
  })

  it('should accept a type argument that names the values', () => {
    const named: Except<[number, string]> = Except.sequence<[number, string]>([
      Except.ok(1),
      Except.failed(new Error('x')),
    ])
    void named
  })

  it('should reject an optional item that is not an Except', () => {
    const items: [Except<number>, Either<string, string>?] = [Except.ok(1)]
    // @ts-expect-error an optional item must be an Except too
    Except.sequence(items)
  })

  it('should reject an item that is or may be undefined', () => {
    // @ts-expect-error undefined is not an Except
    Except.sequence([Except.ok(1), undefined])
    const maybe = {} as Except<number> | undefined
    // @ts-expect-error the item may be undefined
    Except.sequence([Except.ok(1), maybe])
  })

  it('should reject a wrong value beside an inline failure', () => {
    // @ts-expect-error the value is a number, not a string
    const wrong: Except<string[]> = Except.sequence([
      Except.ok(1),
      Except.failed(new Error('x')),
    ])
    void wrong
  })

  it('should fit an object with a method when its type is named', () => {
    type User = { name: string; greet(): string }
    const users: Except<User[]> = Except.sequence([
      Except.ok<User>({
        name: 'Ada',
        greet() {
          return this.name
        },
      }),
    ])
    expectTypeOf(users).toEqualTypeOf<Except<User[]>>()
  })
})

describe('Except helper types', () => {
  it('should type join as the inner Except', () => {
    expectTypeOf(Except.join(Except.ok(Except.ok(1)))).toEqualTypeOf<
      Except<number>
    >()
    // @ts-expect-error the value must itself be an Except
    Except.join(Except.ok(1))
  })

  it('should type as by its value, widened by an explicit type argument', () => {
    expectTypeOf(Except.ok(1).as('x')).toEqualTypeOf<Except<string>>()
    expectTypeOf(Except.ok(1).as<string | undefined>('x')).toEqualTypeOf<
      Except<string | undefined>
    >()
  })

  it('should type asUnit as Except<Unit>', () => {
    expectTypeOf(Except.ok(1).asUnit()).toEqualTypeOf<Except<Unit>>()
  })
})
