import { describe, it, expectTypeOf } from 'vitest'
import { Either, Except, type Unit } from '../src/index.js'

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

  it('should take the Left type first with onError', () => {
    const effect = () => 1
    const onError = (e: unknown) => String(e)
    expectTypeOf(
      Either.tryCatch<string, number>(effect, onError)
    ).toEqualTypeOf<Either<string, number>>()
    expectTypeOf(Either.tryCatch<number>(effect)).toEqualTypeOf<
      Either<unknown, number>
    >()
    // @ts-expect-error the Left type comes first, as in Either<L, R>
    Either.tryCatch<number, string>(effect, onError)
  })
})

describe('Either constructors', () => {
  it('should type left with a never Right by default', () => {
    expectTypeOf(Either.left('e')).toEqualTypeOf<Either<string, never>>()
  })

  it('should type right with a never Left by default', () => {
    expectTypeOf(Either.right(1)).toEqualTypeOf<Either<never, number>>()
  })

  it('should take the Left type first in right', () => {
    expectTypeOf(Either.right<string, number>(1)).toEqualTypeOf<
      Either<string, number>
    >()
    // @ts-expect-error the Left type comes first, so 1 is not a string
    Either.right<number, string>(1)
    // @ts-expect-error naming only the Left leaves the Right at never
    Either.right<string>('a')
  })

  it('should infer right from its context', () => {
    const e: Either<string, number> = Either.right(1)
    expectTypeOf(e).toEqualTypeOf<Either<string, number>>()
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

describe('Either.isLeft and Either.isRight', () => {
  const e = Either.fromNullable(1 as number | null, () => 'missing')

  it('should narrow the Right to never where isLeft is true', () => {
    if (e.isLeft()) {
      expectTypeOf(e).toEqualTypeOf<Either<string, never>>()
    } else {
      expectTypeOf(e).toEqualTypeOf<Either<string, number>>()
    }
  })

  it('should narrow the Left to never where isRight is true', () => {
    if (e.isRight()) {
      expectTypeOf(e).toEqualTypeOf<Either<never, number>>()
    } else {
      expectTypeOf(e).toEqualTypeOf<Either<string, number>>()
    }
  })
})

describe('Either variance', () => {
  it('should be covariant on both sides', () => {
    const literal = Either.right<'e', 'a'>('a')
    const widened: Either<string, string> = literal
    expectTypeOf(widened).toEqualTypeOf<Either<string, string>>()
  })

  it('should reject a wider Right where a narrower one is expected', () => {
    const wide = Either.right<string, string>('a')
    // @ts-expect-error the Right may be something other than 'a'
    const narrow: Either<string, 'a'> = wide
    void narrow
  })

  it('should reject a wider Left where a narrower one is expected', () => {
    const wide = Either.right<string, string>('a')
    // @ts-expect-error the Left may be something other than 'e'
    const narrow: Either<'e', string> = wide
    void narrow
  })
})

describe('Either operations', () => {
  const e = Either.right<string, number>(1)

  it('should type map with the new Right type', () => {
    expectTypeOf(e.map((n) => String(n))).toEqualTypeOf<
      Either<string, string>
    >()
  })

  it('should type bind with the new Right type', () => {
    expectTypeOf(
      e.bind((n) => Either.right<string, boolean>(n > 0))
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

  it('should type the handler parameters of match from the Either', () => {
    const result = e.match({
      left: (l) => {
        expectTypeOf(l).toEqualTypeOf<string>()
        return l.length
      },
      right: (r) => {
        expectTypeOf(r).toEqualTypeOf<number>()
        return String(r)
      },
    })
    expectTypeOf(result).toEqualTypeOf<number | string>()
  })

  it('should type match as one type when both handlers return it', () => {
    const result = e.match({ left: (l) => l, right: (r) => String(r) })
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should let match name one type for both handlers', () => {
    const result = e.match<string>({ left: (l) => l, right: (r) => String(r) })
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should type tap as the same Either', () => {
    expectTypeOf(e.tap(() => {})).toEqualTypeOf<Either<string, number>>()
  })
})

describe('Either failure side', () => {
  const e = Either.right<string, number>(1)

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
      const n = yield Either.right<string, number>(1)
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

describe('Either.sequence and Either.traverse', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }

  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(
      Either.sequence([Either.right(1), Either.right('a')])
    ).toEqualTypeOf<Either<never, [number, string]>>()
    expectTypeOf(
      Either.sequence([Either.right(1), Either.right('a')] as const)
    ).toEqualTypeOf<Either<never, [number, string]>>()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: Either<string, number>[] = []
    expectTypeOf(Either.sequence(items)).toEqualTypeOf<
      Either<string, number[]>
    >()
    const frozen: readonly Either<string, number>[] = []
    expectTypeOf(Either.sequence(frozen)).toEqualTypeOf<
      Either<string, number[]>
    >()
  })

  it('should give the union of the Lefts', () => {
    const port = Either.right<string, number>(1)
    const ok = Either.right<HostError, boolean>(true)
    expectTypeOf(Either.sequence([port, ok])).toEqualTypeOf<
      Either<string | HostError, [number, boolean]>
    >()
    const mixed: (Either<string, number> | Either<HostError, string>)[] = []
    expectTypeOf(Either.sequence(mixed)).toEqualTypeOf<
      Either<string | HostError, (number | string)[]>
    >()
  })

  it('should infer an inline Left on its own, not from the parameter', () => {
    expectTypeOf(
      Either.sequence([Either.left('e'), Either.right(1)])
    ).toEqualTypeOf<Either<string, [never, number]>>()
  })

  it('should give Either<never, []> for an empty tuple', () => {
    expectTypeOf(Either.sequence([])).toEqualTypeOf<Either<never, []>>()
  })

  it('should type traverse as an Either of an array', () => {
    const result = Either.traverse(['1'], (s, i) => {
      expectTypeOf(s).toEqualTypeOf<string>()
      expectTypeOf(i).toEqualTypeOf<number>()
      return Either.right<string, number>(Number(s))
    })
    expectTypeOf(result).toEqualTypeOf<Either<string, number[]>>()
  })

  it('should reject an array holding something other than an Either', () => {
    // @ts-expect-error every item must be an Either
    Either.sequence([Except.ok(1)])
  })

  it('should fit inline items to a declared result type', () => {
    const tuple: Either<string, [number, string]> = Either.sequence([
      Either.right(1),
      Either.left('x'),
    ])
    const array: Either<string, number[]> = Either.sequence([
      Either.right(1),
      Either.left('x'),
    ])
    const rights: Either<string, [number, string]> = Either.sequence([
      Either.right(1),
      Either.right('a'),
    ])
    const declared = (): Either<string | HostError, [number, string]> =>
      Either.sequence([Either.left('x'), Either.left(new HostError())])
    expectTypeOf(tuple).toEqualTypeOf<Either<string, [number, string]>>()
    expectTypeOf(array).toEqualTypeOf<Either<string, number[]>>()
    expectTypeOf(rights).toEqualTypeOf<Either<string, [number, string]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<
      Either<string | HostError, [number, string]>
    >()
  })

  it('should keep an optional item optional', () => {
    const items: [Either<string, number>, Either<HostError, string>?] = [
      Either.right(1),
    ]
    expectTypeOf(Either.sequence(items)).toEqualTypeOf<
      Either<string | HostError, [number, string?]>
    >()
  })

  it('should accept a type argument that names the values', () => {
    const named: Either<string, [number, string]> = Either.sequence<
      [number, string]
    >([Either.right(1), Either.left('x')])
    void named
  })

  it('should reject an optional item that is not an Either', () => {
    const items: [Either<string, number>, Except<string>?] = [Either.right(1)]
    // @ts-expect-error an optional item must be an Either too
    Either.sequence(items)
  })

  it('should reject an item that is or may be undefined', () => {
    // @ts-expect-error undefined is not an Either
    Either.sequence([Either.right(1), undefined])
    const maybe = {} as Either<string, number> | undefined
    // @ts-expect-error the item may be undefined
    Either.sequence([Either.right(1), maybe])
  })

  it('should reject an inline item of the wrong type', () => {
    // @ts-expect-error the Left is a number, not a string
    const left: Either<string, number[]> = Either.sequence([
      Either.right(1),
      Either.left(3),
    ])
    void left
    // @ts-expect-error the Right is a string, not a number
    const right: Either<string, number[]> = Either.sequence([
      Either.right('a'),
      Either.left('x'),
    ])
    void right
  })

  it('should fit an object with a method when its type is named', () => {
    type User = { name: string; greet(): string }
    const users: Either<string, User[]> = Either.sequence([
      Either.right<never, User>({
        name: 'Ada',
        greet() {
          return this.name
        },
      }),
    ])
    expectTypeOf(users).toEqualTypeOf<Either<string, User[]>>()
  })
})

describe('Either.sequenceAll', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }

  it('should keep a tuple as a tuple, with or without as const', () => {
    expectTypeOf(
      Either.sequenceAll([Either.right(1), Either.right('a')])
    ).toEqualTypeOf<Either<never[], [number, string]>>()
    expectTypeOf(
      Either.sequenceAll([Either.right(1), Either.right('a')] as const)
    ).toEqualTypeOf<Either<never[], [number, string]>>()
  })

  it('should give an array of the union of the Lefts', () => {
    const port = Either.right<string, number>(1)
    const ok = Either.right<HostError, boolean>(true)
    const name = Either.right<string, string>('a')
    expectTypeOf(Either.sequenceAll([port, ok])).toEqualTypeOf<
      Either<(string | HostError)[], [number, boolean]>
    >()
    expectTypeOf(Either.sequenceAll([port, ok, name])).toEqualTypeOf<
      Either<(string | HostError)[], [number, boolean, string]>
    >()
  })

  it('should give an array for an array, readonly or not', () => {
    const items: Either<string, number>[] = []
    expectTypeOf(Either.sequenceAll(items)).toEqualTypeOf<
      Either<string[], number[]>
    >()
    const frozen: readonly Either<string, number>[] = []
    expectTypeOf(Either.sequenceAll(frozen)).toEqualTypeOf<
      Either<string[], number[]>
    >()
    const mixed: (Either<string, number> | Either<HostError, string>)[] = []
    expectTypeOf(Either.sequenceAll(mixed)).toEqualTypeOf<
      Either<(string | HostError)[], (number | string)[]>
    >()
  })

  it('should infer an inline Left on its own, not from the parameter', () => {
    expectTypeOf(
      Either.sequenceAll([Either.left('e'), Either.right(1)])
    ).toEqualTypeOf<Either<string[], [never, number]>>()
  })

  it('should give Either<never[], []> for an empty tuple', () => {
    expectTypeOf(Either.sequenceAll([])).toEqualTypeOf<Either<never[], []>>()
  })

  it('should reject an array holding something other than an Either', () => {
    // @ts-expect-error every item must be an Either
    Either.sequenceAll([Except.ok(1)])
  })

  it('should fit inline items to a declared result type', () => {
    const tuple: Either<string[], [number, string]> = Either.sequenceAll([
      Either.right(1),
      Either.left('x'),
    ])
    const array: Either<string[], number[]> = Either.sequenceAll([
      Either.right(1),
      Either.left('x'),
    ])
    const rights: Either<string[], [number, string]> = Either.sequenceAll([
      Either.right(1),
      Either.right('a'),
    ])
    const declared = (): Either<(string | HostError)[], [number, string]> =>
      Either.sequenceAll([Either.left('x'), Either.left(new HostError())])
    expectTypeOf(tuple).toEqualTypeOf<Either<string[], [number, string]>>()
    expectTypeOf(array).toEqualTypeOf<Either<string[], number[]>>()
    expectTypeOf(rights).toEqualTypeOf<Either<string[], [number, string]>>()
    expectTypeOf(declared).returns.toEqualTypeOf<
      Either<(string | HostError)[], [number, string]>
    >()
  })

  it('should keep an optional item optional', () => {
    const items: [Either<string, number>, Either<HostError, string>?] = [
      Either.right(1),
    ]
    expectTypeOf(Either.sequenceAll(items)).toEqualTypeOf<
      Either<(string | HostError)[], [number, string?]>
    >()
  })

  it('should accept a type argument that names the values', () => {
    const named: Either<string[], [number, string]> = Either.sequenceAll<
      [number, string]
    >([Either.right(1), Either.left('x')])
    void named
  })

  it('should reject an optional item that is not an Either', () => {
    const items: [Either<string, number>, Except<string>?] = [Either.right(1)]
    // @ts-expect-error an optional item must be an Either too
    Either.sequenceAll(items)
  })

  it('should reject an item that is or may be undefined', () => {
    // @ts-expect-error undefined is not an Either
    Either.sequenceAll([Either.right(1), undefined])
    const maybe = {} as Either<string, number> | undefined
    // @ts-expect-error the item may be undefined
    Either.sequenceAll([Either.right(1), maybe])
  })

  it('should reject an inline item of the wrong type', () => {
    // @ts-expect-error the Left is a number, not a string
    const left: Either<string[], number[]> = Either.sequenceAll([
      Either.right(1),
      Either.left(3),
    ])
    void left
    // @ts-expect-error the Right is a string, not a number
    const right: Either<string[], number[]> = Either.sequenceAll([
      Either.right('a'),
      Either.left('x'),
    ])
    void right
  })

  it('should fit an object with a method when its type is named', () => {
    type User = { name: string; greet(): string }
    const users: Either<string[], User[]> = Either.sequenceAll([
      Either.right<never, User>({
        name: 'Ada',
        greet() {
          return this.name
        },
      }),
    ])
    expectTypeOf(users).toEqualTypeOf<Either<string[], User[]>>()
  })
})

describe('Either.do with sequence', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }

  it('binds the tuple and takes the union of the Lefts', () => {
    const parsePort = (s: string): Either<string, number> =>
      Either.right(Number(s))
    const checkHost = (h: string): Either<HostError, string> => Either.right(h)
    const result = Either.do(function* () {
      const pair = yield* Either.sequence([parsePort('80'), checkHost('h')])
      expectTypeOf(pair).toEqualTypeOf<[number, string]>()
      return pair[1]
    })
    expectTypeOf(result).toEqualTypeOf<Either<string | HostError, string>>()
  })
})

describe('Either.sequenceAll with bimap', () => {
  type FieldError = { field: string; message: string }
  type MergedError = { messages: string[] }
  type Form = { name: string; age: number; email: string }

  it('types the tuple for build and the Left array for merge', () => {
    const name = Either.right<FieldError, string>('Ada')
    const age = Either.right<FieldError, number>(36)
    const email = Either.right<FieldError, string>('ada@example.com')
    const result = Either.sequenceAll([name, age, email]).bimap(
      (errors): MergedError => {
        expectTypeOf(errors).toEqualTypeOf<FieldError[]>()
        return { messages: errors.map((e) => e.message) }
      },
      (fields): Form => {
        expectTypeOf(fields).toEqualTypeOf<[string, number, string]>()
        const [n, a, e] = fields
        return { name: n, age: a, email: e }
      }
    )
    expectTypeOf(result).toEqualTypeOf<Either<MergedError, Form>>()
  })
})

describe('Either.do with sequenceAll', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }

  it('binds the tuple and takes an array of the union of the Lefts', () => {
    const parsePort = (s: string): Either<string, number> =>
      Either.right(Number(s))
    const checkHost = (h: string): Either<HostError, string> => Either.right(h)
    const result = Either.do(function* () {
      const pair = yield* Either.sequenceAll([parsePort('80'), checkHost('h')])
      expectTypeOf(pair).toEqualTypeOf<[number, string]>()
      return pair[1]
    })
    expectTypeOf(result).toEqualTypeOf<Either<(string | HostError)[], string>>()
  })
})

describe('Either helper types', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }

  it('should keep one Left type through join', () => {
    const nested = {} as Either<string, Either<string, number>>
    expectTypeOf(Either.join(nested)).toEqualTypeOf<Either<string, number>>()
  })

  it('should type join of a Right holding a Left', () => {
    expectTypeOf(Either.join(Either.of(Either.left('e')))).toEqualTypeOf<
      Either<string, never>
    >()
  })

  it('should accept an inner Left that is a subtype, widened as bind does', () => {
    const nested = {} as Either<Error, Either<HostError, number>>
    expectTypeOf(Either.join(nested)).toEqualTypeOf<Either<Error, number>>()
  })

  it('should reject unrelated Left types in join', () => {
    const nested = {} as Either<string, Either<number, number>>
    // @ts-expect-error string and number Lefts don't mix
    Either.join(nested)
  })

  it('should widen as with an explicit type argument', () => {
    type Change = { id: number }
    const change: Change = { id: 1 }
    const applied = Either.right<string, string>('saved')
    expectTypeOf(applied.as<Change | undefined>(change)).toEqualTypeOf<
      Either<string, Change | undefined>
    >()
    expectTypeOf(applied.as(change)).toEqualTypeOf<Either<string, Change>>()
  })

  it('should type asUnit as Either<L, Unit>', () => {
    expectTypeOf(Either.right<string, number>(1).asUnit()).toEqualTypeOf<
      Either<string, Unit>
    >()
  })

  it('should bind the value type of as in Either.do', () => {
    Either.do(function* () {
      const s = yield* Either.right<string, number>(1).as('x')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })
})
