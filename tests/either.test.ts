import { describe, it, expect, vi } from 'vitest'
import * as fc from 'fast-check'
import { Do, Either, Except } from '../src/index.js'
import {
  DEPTH,
  itObeysDoLaws,
  itObeysMonadLaws,
  thrownBy,
} from './test-utils.js'

const arbEither: fc.Arbitrary<Either<string, number>> = fc.oneof(
  fc.integer().map((n) => Either.right<string, number>(n)),
  fc.string().map((s) => Either.left<string, number>(s))
)
type View = readonly ['left', string] | readonly ['right', number]
const view = (e: Either<string, number>) =>
  e.fold<View>(
    (l) => ['left', l],
    (r) => ['right', r]
  )

describe('Either laws', () => {
  itObeysMonadLaws({
    of: (a) => Either.of(a) as Either<string, number>,
    arb: arbEither,
    equals: (x, y) => JSON.stringify(view(x)) === JSON.stringify(view(y)),
  })
  itObeysDoLaws({
    of: (a) => Either.of(a) as Either<string, number>,
    arb: arbEither,
    equals: (x, y) => JSON.stringify(view(x)) === JSON.stringify(view(y)),
    do: (block) => Either.do(block),
  })
})

describe('Either.tryCatch', () => {
  it('should return a Right holding the value the effect returns', () => {
    const result = Either.tryCatch(() => 1)
    expect(result.isRight()).toBe(true)
    expect(result.getOrElse(() => 0)).toBe(1)
  })

  it('should return a Left holding the thrown value without onError', () => {
    const thrown = new Error('boom')
    const result = Either.tryCatch(() => {
      throw thrown
    })
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => undefined)).toBe(thrown)
  })

  it('should return a Left holding what onError returns', () => {
    const result = Either.tryCatch(
      () => {
        throw new Error('boom')
      },
      (e) => `caught: ${(e as Error).message}`
    )
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => '')).toBe('caught: boom')
  })
})

describe('Either', () => {
  type Err = string

  const parseNumber = (s: string): Either<Err, number> => {
    const n = parseFloat(s)
    return isNaN(n) ? Either.left(`'${s}' is not a number`) : Either.right(n)
  }

  const reciprocal = (n: number): Either<Err, number> => {
    return n === 0 ? Either.left('division by zero') : Either.right(1 / n)
  }

  it('should pass with correct data', () => {
    const program = parseNumber('10').bind(reciprocal)
    const expected = 'Reciprocal is 0.1'
    const result = program.fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })

  it('should error with invalid number', () => {
    const program = parseNumber('0').bind(reciprocal)
    const expected = 'Error: division by zero'
    const result = program.fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })

  it('should error with invalid data', () => {
    const program = parseNumber('a').bind(reciprocal)
    const expected = "Error: 'a' is not a number"
    const result = program.fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })
})

describe('Either constructors', () => {
  it('of returns a Right holding the value', () => {
    const result = Either.of(5)
    expect(result.isRight()).toBe(true)
    expect(result.getOrElse(() => 0)).toBe(5)
  })

  it('fromNullable returns a Left from onNull for null', () => {
    const onNull = vi.fn(() => 'missing')
    const result = Either.fromNullable<string, number>(null, onNull)
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => '')).toBe('missing')
    expect(onNull).toHaveBeenCalledTimes(1)
  })

  it('fromNullable returns a Left from onNull for undefined', () => {
    const onNull = vi.fn(() => 'missing')
    const result = Either.fromNullable<string, number>(undefined, onNull)
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => '')).toBe('missing')
    expect(onNull).toHaveBeenCalledTimes(1)
  })

  it('fromNullable returns a Right for a value, even a falsy one, without calling onNull', () => {
    const onNull = vi.fn(() => 'missing')
    const value = Either.fromNullable<string, number>(3, onNull)
    const zero = Either.fromNullable<string, number>(0, onNull)
    expect(value.isRight()).toBe(true)
    expect(value.getOrElse(() => -1)).toBe(3)
    expect(zero.isRight()).toBe(true)
    expect(zero.getOrElse(() => -1)).toBe(0)
    expect(onNull).not.toHaveBeenCalled()
  })
})

describe('Either inspectors', () => {
  it('isLeft and isRight report the branch', () => {
    const left = Either.left<string, number>('e')
    const right = Either.right<string, number>(1)
    expect(left.isLeft()).toBe(true)
    expect(left.isRight()).toBe(false)
    expect(right.isLeft()).toBe(false)
    expect(right.isRight()).toBe(true)
  })
})

describe('Either extractors', () => {
  it('swap turns a Right into a Left holding the same value', () => {
    const swapped = Either.right<string, number>(1).swap()
    expect(swapped.isLeft()).toBe(true)
    expect(swapped.swap().getOrElse(() => 0)).toBe(1)
  })

  it('swap turns a Left into a Right holding the same value', () => {
    const swapped = Either.left<string, number>('e').swap()
    expect(swapped.isRight()).toBe(true)
    expect(swapped.getOrElse(() => '')).toBe('e')
  })

  it('getOrElse returns the Right value without calling the fallback', () => {
    const fallback = vi.fn(() => 0)
    expect(Either.right<string, number>(7).getOrElse(fallback)).toBe(7)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('getOrElse calls the fallback with the Left value', () => {
    const fallback = vi.fn((l: string) => l.length)
    expect(Either.left<string, number>('abc').getOrElse(fallback)).toBe(3)
    expect(fallback).toHaveBeenCalledWith('abc')
  })

  it('match calls only the right handler for a Right', () => {
    const left = vi.fn((l: string) => `left ${l}`)
    const right = vi.fn((r: number) => `right ${r}`)
    expect(Either.right<string, number>(2).match({ left, right })).toBe(
      'right 2'
    )
    expect(right).toHaveBeenCalledWith(2)
    expect(left).not.toHaveBeenCalled()
  })

  it('match calls only the left handler for a Left', () => {
    const left = vi.fn((l: string) => `left ${l}`)
    const right = vi.fn((r: number) => `right ${r}`)
    expect(Either.left<string, number>('e').match({ left, right })).toBe(
      'left e'
    )
    expect(left).toHaveBeenCalledWith('e')
    expect(right).not.toHaveBeenCalled()
  })
})

describe('Either.bind', () => {
  const half = (n: number): Either<string, number> =>
    n % 2 === 0 ? Either.right(n / 2) : Either.left('odd')

  it('chains a step on a Right', () => {
    expect(view(Either.right<string, number>(4).bind(half))).toStrictEqual([
      'right',
      2,
    ])
    expect(view(Either.right<string, number>(3).bind(half))).toStrictEqual([
      'left',
      'odd',
    ])
  })

  it('passes a Left through without calling f', () => {
    const f = vi.fn(half)
    expect(view(Either.left<string, number>('e').bind(f))).toStrictEqual([
      'left',
      'e',
    ])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Either.join', () => {
  it('flattens a Right holding a Right', () => {
    const nested = Either.right<string, Either<string, number>>(Either.right(1))
    expect(view(Either.join(nested))).toStrictEqual(['right', 1])
  })

  it('gives an outer Left as it is', () => {
    const left = { code: 'outer' }
    const nested = Either.left<typeof left, Either<typeof left, number>>(left)
    const joined = Either.join(nested)
    expect(
      joined.fold<unknown>(
        (l) => l,
        () => 'right'
      )
    ).toBe(left)
  })

  it('gives the Left a Right holds', () => {
    const left = { code: 'inner' }
    const nested = Either.right<typeof left, Either<typeof left, number>>(
      Either.left(left)
    )
    expect(
      Either.join(nested).fold<unknown>(
        (l) => l,
        () => 'right'
      )
    ).toBe(left)
  })
})

describe('Either.as and Either.asUnit', () => {
  const raw = (e: Either<unknown, unknown>) =>
    e.fold<readonly [string, unknown]>(
      (l) => ['left', l],
      (r) => ['right', r]
    )

  it('replaces a Right value', () => {
    const right = Either.right<string, number>(3)
    expect(raw(right.as('b'))).toStrictEqual(['right', 'b'])
    expect(raw(right.asUnit())).toStrictEqual(['right', undefined])
  })

  it('returns a Left as the same instance', () => {
    const left = Either.left<string, number>('bad')
    expect(left.as('b')).toBe(left)
    expect(left.asUnit()).toBe(left)
  })

  it('binds the replaced value in Either.do', () => {
    const prog = Either.do(function* () {
      const x = yield* Either.right<string, number>(1).as('b')
      return x
    })
    expect(raw(prog)).toStrictEqual(['right', 'b'])
  })
})

describe('Either.mapLeft', () => {
  it('maps a Left', () => {
    expect(
      view(Either.left<string, number>('bad').mapLeft((m) => m.toUpperCase()))
    ).toStrictEqual(['left', 'BAD'])
  })

  it('passes a Right through without calling f', () => {
    const f = vi.fn((m: string) => m.toUpperCase())
    expect(view(Either.right<string, number>(3).mapLeft(f))).toStrictEqual([
      'right',
      3,
    ])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Either.bimap', () => {
  it('calls only onLeft on a Left', () => {
    const onLeft = vi.fn((m: string) => m.length)
    const onRight = vi.fn((n: number) => n * 2)
    const result = Either.left<string, number>('bad').bimap(onLeft, onRight)
    expect(
      result.fold<readonly [string, number]>(
        (l) => ['left', l],
        (r) => ['right', r]
      )
    ).toStrictEqual(['left', 3])
    expect(onRight).not.toHaveBeenCalled()
  })

  it('calls only onRight on a Right', () => {
    const onLeft = vi.fn((m: string) => m.length)
    const onRight = vi.fn((n: number) => n * 2)
    const result = Either.right<string, number>(4).bimap(onLeft, onRight)
    expect(
      result.fold<readonly [string, number]>(
        (l) => ['left', l],
        (r) => ['right', r]
      )
    ).toStrictEqual(['right', 8])
    expect(onLeft).not.toHaveBeenCalled()
  })
})

describe('Either.catchError', () => {
  it('passes a Right through without calling the handler', () => {
    const handler = vi.fn(() => Either.right<string, number>(0))
    expect(
      view(Either.right<string, number>(5).catchError(handler))
    ).toStrictEqual(['right', 5])
    expect(handler).not.toHaveBeenCalled()
  })

  it('replaces a Left with the Right the handler returns', () => {
    const handler = vi.fn((m: string) => Either.right<string, number>(m.length))
    expect(
      view(Either.left<string, number>('abc').catchError(handler))
    ).toStrictEqual(['right', 3])
    expect(handler).toHaveBeenCalledWith('abc')
  })

  it('replaces a Left with the Left the handler returns', () => {
    expect(
      view(
        Either.left<string, number>('abc').catchError((m) =>
          Either.left<string, number>(`${m}!`)
        )
      )
    ).toStrictEqual(['left', 'abc!'])
  })
})

describe('Either.tap', () => {
  it('calls f with the Right value and keeps the value', () => {
    const f = vi.fn()
    expect(view(Either.right<string, number>(7).tap(f))).toStrictEqual([
      'right',
      7,
    ])
    expect(f).toHaveBeenCalledWith(7)
  })

  it('passes a Left through without calling f', () => {
    const f = vi.fn()
    expect(view(Either.left<string, number>('e').tap(f))).toStrictEqual([
      'left',
      'e',
    ])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Either throw behaviour', () => {
  it('fold lets a throw from the handler it runs propagate from the call', () => {
    const boom = new Error('boom')
    const throwing = (): never => {
      throw boom
    }
    expect(
      thrownBy(() => Either.left<string, number>('e').fold(throwing, () => 0))
    ).toBe(boom)
    expect(
      thrownBy(() => Either.right<string, number>(1).fold(() => 0, throwing))
    ).toBe(boom)
  })

  it('match lets a throw from the handler it runs propagate from the call', () => {
    const boom = new Error('boom')
    const throwing = (): never => {
      throw boom
    }
    expect(
      thrownBy(() =>
        Either.left<string, number>('e').match({
          left: throwing,
          right: () => 0,
        })
      )
    ).toBe(boom)
    expect(
      thrownBy(() =>
        Either.right<string, number>(1).match({
          left: () => 0,
          right: throwing,
        })
      )
    ).toBe(boom)
  })

  it('getOrElse lets a throw from the fallback propagate from the call', () => {
    const boom = new Error('boom')
    const throwing = (): never => {
      throw boom
    }
    expect(
      thrownBy(() => Either.left<string, number>('e').getOrElse(throwing))
    ).toBe(boom)
  })

  it('fromNullable lets a throw from onNull propagate from the call', () => {
    const boom = new Error('boom')
    const throwing = (): never => {
      throw boom
    }
    expect(thrownBy(() => Either.fromNullable(null, throwing))).toBe(boom)
  })

  it('tap lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.right<string, number>(1).tap(() => {
        throw boom
      })
    ).toThrow(boom)
  })

  it('mapLeft lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.left<string, number>('e').mapLeft(() => {
        throw boom
      })
    ).toThrow(boom)
  })

  it('bimap lets a throw from the function called propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.right<string, number>(1).bimap(
        (m) => m,
        () => {
          throw boom
        }
      )
    ).toThrow(boom)
  })

  it('catchError lets a throw from the handler propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.left<string, number>('e').catchError(
        (): Either<string, number> => {
          throw boom
        }
      )
    ).toThrow(boom)
  })

  it('map lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.right<string, number>(1).map(() => {
        throw boom
      })
    ).toThrow(boom)
  })

  it('map on a Left does not call f', () => {
    const f = vi.fn((n: number) => n + 1)
    const result = Either.left<string, number>('e').map(f)
    expect(f).not.toHaveBeenCalled()
    expect(result.isLeft()).toBe(true)
  })

  it('bind lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.right<string, number>(1).bind((): Either<string, number> => {
        throw boom
      })
    ).toThrow(boom)
  })

  it('tryCatch lets a throw from onError propagate', () => {
    const fromOnError = new Error('from onError')
    expect(() =>
      Either.tryCatch(
        () => {
          throw new Error('from effect')
        },
        () => {
          throw fromOnError
        }
      )
    ).toThrow(fromOnError)
  })
})

describe('Either.do', () => {
  const half = (n: number): Either<string, number> =>
    n % 2 === 0 ? Either.right(n / 2) : Either.left(`${n} is odd`)

  it('binds each Right and returns the block result', () => {
    const result = Either.do(function* () {
      const a = yield* half(8)
      const b = yield* half(a)
      return a + b
    })
    expect(view(result)).toStrictEqual(['right', 6])
  })

  it('stops at the first Left; code after it never runs', () => {
    const after = vi.fn()
    const result = Either.do(function* () {
      const a = yield* half(3)
      after()
      return a
    })
    expect(view(result)).toStrictEqual(['left', '3 is odd'])
    expect(after).not.toHaveBeenCalled()
  })

  it('gives a Right of the result when the block yields nothing', () => {
    const result = Either.do<Either<string, number>, number>(function* () {
      return 7
    })
    expect(view(result)).toStrictEqual(['right', 7])
  })

  it('lets a throw in the block propagate from the do call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.do(function* () {
        yield* half(2)
        throw boom
      })
    ).toThrow(boom)
  })
})

describe('Either.do at depth', () => {
  it('runs a loop that yields DEPTH times', () => {
    const result = Either.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++)
        sum += yield* Either.right<string, number>(1)
      return sum
    })
    expect(view(result)).toStrictEqual(['right', DEPTH])
  })

  it('gives a Left yielded after DEPTH steps', () => {
    const result = Either.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++)
        sum += yield* Either.right<string, number>(1)
      yield* Either.left<string, number>(`stopped at ${sum}`)
      return sum
    })
    expect(view(result)).toStrictEqual(['left', `stopped at ${DEPTH}`])
  })

  it('lets a throw after DEPTH steps propagate from the do call', () => {
    const boom = new Error('boom')
    let caught: unknown
    try {
      Either.do(function* () {
        for (let i = 0; i < DEPTH; i++) yield* Either.right<string, number>(1)
        throw boom
      })
    } catch (e) {
      caught = e
    }
    // toBe, so a stack overflow can't pass as the expected throw.
    expect(caught).toBe(boom)
  })
})

describe('Either.do steps', () => {
  it('throws a TypeError when the block yields a monad of another kind', () => {
    // Only a cast can reach this: the types reject the block.
    const foreign = Except.ok(1) as unknown as Either<string, number>
    expect(() =>
      Either.do(function* () {
        return yield* foreign
      })
    ).toThrow(new TypeError('Either.do: the block must yield Eithers'))
  })

  it('does not run a catch or finally around a yielded Left', () => {
    const caught = vi.fn()
    const cleanup = vi.fn()
    const result = Either.do(function* () {
      try {
        return yield* Either.left<string, number>('stop')
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    expect(view(result)).toStrictEqual(['left', 'stop'])
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
  })

  it('gives what Do.run gives over Either.of, in the same number of steps', async () => {
    await fc.assert(
      fc.property(fc.array(arbEither), (items) => {
        const counted = () => {
          let steps = 0
          const block = function* () {
            let sum = 0
            for (const item of items) {
              steps++
              sum += yield* item
            }
            return sum
          }
          return { block, steps: () => steps }
        }
        const own = counted()
        const generic = counted()
        const result = Either.do(own.block)
        const expected = Do.run(Either.of, generic.block) as Either<
          string,
          number
        >
        expect(view(result)).toStrictEqual(view(expected))
        expect(own.steps()).toBe(generic.steps())
      })
    )
  })
})

describe('Either failure-side laws', () => {
  const str = fc.func<[string], string>(fc.string())
  const num = fc.func<[number], number>(fc.integer())

  it('mapLeft(id) is the identity', async () => {
    await fc.assert(
      fc.property(arbEither, (x) => {
        expect(view(x.mapLeft((l) => l))).toStrictEqual(view(x))
      })
    )
  })

  it('mapLeft composes', async () => {
    await fc.assert(
      fc.property(arbEither, str, str, (x, f, g) => {
        expect(view(x.mapLeft(f).mapLeft(g))).toStrictEqual(
          view(x.mapLeft((l) => g(f(l))))
        )
      })
    )
  })

  it('bimap(f, g) is mapLeft(f).map(g)', async () => {
    await fc.assert(
      fc.property(arbEither, str, num, (x, f, g) => {
        expect(view(x.bimap(f, g))).toStrictEqual(view(x.mapLeft(f).map(g)))
      })
    )
  })

  it('tap with a no-op is the identity', async () => {
    await fc.assert(
      fc.property(arbEither, (x) => {
        expect(view(x.tap(() => {}))).toStrictEqual(view(x))
      })
    )
  })

  it('catchError on a Left is the handler applied to it', async () => {
    await fc.assert(
      fc.property(
        fc.string(),
        fc.func<[string], Either<string, number>>(arbEither),
        (e, h) => {
          expect(
            view(Either.left<string, number>(e).catchError(h))
          ).toStrictEqual(view(h(e)))
        }
      )
    )
  })

  it('catchError on a Right is the Right', async () => {
    await fc.assert(
      fc.property(
        fc.integer(),
        fc.func<[string], Either<string, number>>(arbEither),
        (a, h) => {
          expect(
            view(Either.right<string, number>(a).catchError(h))
          ).toStrictEqual(['right', a])
        }
      )
    )
  })
})

describe('Either.do with the failure-side helpers', () => {
  const parsePort = (s: string): Either<string, number> =>
    /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`bad port '${s}'`)

  const address = (port: string) =>
    Either.do(function* () {
      const p = yield* parsePort(port).mapLeft((m) => new Error(m))
      return `localhost:${p}`
    })

  it('binds the Right of a mapLeft result', () => {
    expect(
      address('80').fold(
        (e) => e.message,
        (a) => a
      )
    ).toBe('localhost:80')
  })

  it('stops at the mapped Left', () => {
    const result = address('x').fold<Error | undefined>(
      (e) => e,
      () => undefined
    )
    expect(result).toBeInstanceOf(Error)
    expect(result?.message).toBe("bad port 'x'")
  })
})

describe('Either.traverse', () => {
  type ListView = readonly ['left', string] | readonly ['right', number[]]
  const viewList = (e: Either<string, number[]>) =>
    e.fold<ListView>(
      (l) => ['left', l],
      (r) => ['right', r]
    )
  const parse = (s: string): Either<string, number> =>
    /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`bad '${s}'`)

  it('gives Right([]) for an empty array', () => {
    expect(viewList(Either.traverse([], parse))).toStrictEqual(['right', []])
  })

  it('collects the Rights in input order, passing each index', () => {
    const f = vi.fn(parse)
    expect(viewList(Either.traverse(['3', '1', '2'], f))).toStrictEqual([
      'right',
      [3, 1, 2],
    ])
    expect(f.mock.calls).toStrictEqual([
      ['3', 0],
      ['1', 1],
      ['2', 2],
    ])
  })

  it('stops at the first Left; f is not called for later items', () => {
    const f = vi.fn(parse)
    expect(viewList(Either.traverse(['1', 'x', '3', 'y'], f))).toStrictEqual([
      'left',
      "bad 'x'",
    ])
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.traverse(['1'], (): Either<string, number> => {
        throw boom
      })
    ).toThrow(boom)
  })
})

describe('Either.sequence', () => {
  type ListView = readonly ['left', string] | readonly ['right', number[]]
  const viewList = (e: Either<string, number[]>) =>
    e.fold<ListView>(
      (l) => ['left', l],
      (r) => ['right', r]
    )

  it('gives Right([]) for an empty array', () => {
    const items: Either<string, number>[] = []
    expect(viewList(Either.sequence(items))).toStrictEqual(['right', []])
  })

  it('collects the Rights in input order', () => {
    const items: Either<string, number>[] = [
      Either.right(3),
      Either.right(1),
      Either.right(2),
    ]
    expect(viewList(Either.sequence(items))).toStrictEqual(['right', [3, 1, 2]])
  })

  it('gives the first Left', () => {
    const items: Either<string, number>[] = [
      Either.right(1),
      Either.left('first'),
      Either.left('second'),
    ]
    expect(viewList(Either.sequence(items))).toStrictEqual(['left', 'first'])
  })

  it('collects a tuple of mixed Rights into a tuple', () => {
    const port: Either<string, number> = Either.right(8080)
    const host: Either<string, string> = Either.right('localhost')
    expect(
      Either.sequence([host, port]).fold<readonly unknown[]>(
        (l) => ['left', l],
        (r) => r
      )
    ).toStrictEqual(['localhost', 8080])
  })
})

describe('Either.sequenceAll', () => {
  type ListView = readonly ['left', string[]] | readonly ['right', number[]]
  const viewList = (e: Either<string[], number[]>) =>
    e.fold<ListView>(
      (l) => ['left', l],
      (r) => ['right', r]
    )

  it('gives Right([]) for an empty array', () => {
    const items: Either<string, number>[] = []
    expect(viewList(Either.sequenceAll(items))).toStrictEqual(['right', []])
  })

  it('collects the Rights in input order when every item is Right', () => {
    const items: Either<string, number>[] = [
      Either.right(3),
      Either.right(1),
      Either.right(2),
    ]
    expect(viewList(Either.sequenceAll(items))).toStrictEqual([
      'right',
      [3, 1, 2],
    ])
  })

  it('collects every Left in input order, not only the first', () => {
    const items: Either<string, number>[] = [
      Either.right(1),
      Either.left('a'),
      Either.right(2),
      Either.left('b'),
    ]
    expect(viewList(Either.sequenceAll(items))).toStrictEqual([
      'left',
      ['a', 'b'],
    ])
  })

  it('gives every Left when every item is Left', () => {
    const items: Either<string, number>[] = [
      Either.left('a'),
      Either.left('b'),
      Either.left('c'),
    ]
    expect(viewList(Either.sequenceAll(items))).toStrictEqual([
      'left',
      ['a', 'b', 'c'],
    ])
  })

  it('collects a tuple of mixed Rights into a tuple', () => {
    const port: Either<string, number> = Either.right(8080)
    const host: Either<string, string> = Either.right('localhost')
    expect(
      Either.sequenceAll([host, port]).fold<readonly unknown[]>(
        (l) => ['left', l],
        (r) => r
      )
    ).toStrictEqual(['localhost', 8080])
  })

  it('returns a new array, leaving the input untouched', () => {
    const items: Either<string, number>[] = [Either.right(1), Either.right(2)]
    const result = Either.sequenceAll(items).fold<number[]>(
      () => [],
      (r) => r
    )
    expect(result).not.toBe(items)
    result.push(3)
    expect(items).toHaveLength(2)
    const failures: Either<string, number>[] = [Either.left('a')]
    const lefts = Either.sequenceAll(failures).fold<string[]>(
      (l) => l,
      () => []
    )
    lefts.push('b')
    expect(viewList(Either.sequenceAll(failures))).toStrictEqual([
      'left',
      ['a'],
    ])
  })
})

describe('Either many-values laws', () => {
  type ListView = readonly ['left', string] | readonly ['right', number[]]
  const viewList = (e: Either<string, number[]>) =>
    e.fold<ListView>(
      (l) => ['left', l],
      (r) => ['right', r]
    )
  const arbF = fc.func<[number, number], Either<string, number>>(arbEither)

  it('traverse(xs, f) is sequence(xs.map(f))', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer()), arbF, (xs, f) => {
        expect(viewList(Either.traverse(xs, f))).toStrictEqual(
          viewList(Either.sequence(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })

  it('sequence(xs) is the first Left, or else every Right in order', async () => {
    const reference = (xs: Either<string, number>[]): ListView => {
      const values: number[] = []
      for (const x of xs) {
        const v = view(x)
        if (v[0] === 'left') return v
        values.push(v[1])
      }
      return ['right', values]
    }
    await fc.assert(
      fc.property(fc.array(arbEither), (xs) => {
        expect(viewList(Either.sequence(xs))).toStrictEqual(reference(xs))
      })
    )
  })
})

describe('Either.sequenceAll properties', () => {
  type ListView = readonly ['left', string[]] | readonly ['right', number[]]
  const viewList = (e: Either<string[], number[]>) =>
    e.fold<ListView>(
      (l) => ['left', l],
      (r) => ['right', r]
    )
  const countLefts = (xs: Either<string, number>[]) =>
    xs.filter((x) =>
      x.fold(
        () => true,
        () => false
      )
    ).length

  it('sequenceAll(xs) is every Left in order, or else every Right in order', async () => {
    const reference = (xs: Either<string, number>[]): ListView => {
      const lefts: string[] = []
      const rights: number[] = []
      for (const x of xs) {
        x.fold(
          (l) => lefts.push(l),
          (r) => rights.push(r)
        )
      }
      return lefts.length > 0 ? ['left', lefts] : ['right', rights]
    }
    await fc.assert(
      fc.property(fc.array(arbEither), (xs) => {
        expect(viewList(Either.sequenceAll(xs))).toStrictEqual(reference(xs))
      })
    )
  })

  it('the Left holds exactly as many values as there are Lefts', async () => {
    await fc.assert(
      fc.property(fc.array(arbEither), (xs) => {
        const lefts = countLefts(xs)
        Either.sequenceAll(xs).fold(
          (l) => expect(l).toHaveLength(lefts),
          () => expect(lefts).toBe(0)
        )
      })
    )
  })

  it('sequenceAll(xs) is sequence(xs) when every item is Right', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer()), (ns) => {
        const xs = ns.map((n) => Either.right<string, number>(n))
        expect(
          Either.sequenceAll(xs).fold<unknown>(
            (l) => ['left', l],
            (r) => ['right', r]
          )
        ).toStrictEqual(
          Either.sequence(xs).fold<unknown>(
            (l) => ['left', l],
            (r) => ['right', r]
          )
        )
      })
    )
  })

  it("sequenceAll's first Left is sequence's Left", async () => {
    await fc.assert(
      fc.property(fc.array(arbEither), (xs) => {
        fc.pre(countLefts(xs) > 0)
        const all = Either.sequenceAll(xs).fold<unknown>(
          (l) => l[0],
          () => 'right'
        )
        const first = Either.sequence(xs).fold<unknown>(
          (l) => l,
          () => 'right'
        )
        expect(all).toStrictEqual(first)
      })
    )
  })
})

describe('Either.do with sequence', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }
  const parsePort = (s: string): Either<string, number> =>
    /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`bad port '${s}'`)
  const checkHost = (h: string): Either<HostError, string> =>
    h.length > 0 ? Either.right(h) : Either.left(new HostError('no host'))

  const address = (host: string, port: string) =>
    Either.do(function* () {
      const [p, h] = yield* Either.sequence([parsePort(port), checkHost(host)])
      return `${h}:${p}`
    })

  it('binds the tuple of Right values', () => {
    expect(
      address('localhost', '80').fold(
        () => 'left',
        (a) => a
      )
    ).toBe('localhost:80')
  })

  it('stops at the first Left in the tuple', () => {
    expect(
      address('', '80').fold(
        (e) => (e instanceof HostError ? e.message : e),
        (a) => a
      )
    ).toBe('no host')
  })
})

describe('Either.sequenceAll with bimap', () => {
  type FieldError = { field: string; message: string }
  type Form = { name: string; age: number; email: string }

  const checkName = (s: string): Either<FieldError, string> =>
    s.length > 0
      ? Either.right(s)
      : Either.left({ field: 'name', message: 'is required' })
  const checkAge = (n: number): Either<FieldError, number> =>
    Number.isInteger(n) && n >= 0
      ? Either.right(n)
      : Either.left({ field: 'age', message: 'must be a whole number' })
  const checkEmail = (s: string): Either<FieldError, string> =>
    s.includes('@')
      ? Either.right(s)
      : Either.left({ field: 'email', message: 'needs an @' })

  const mergeErrors = (errors: FieldError[]) =>
    errors.map((e) => `${e.field} ${e.message}`).join('; ')

  const validate = (name: string, age: number, email: string) =>
    Either.sequenceAll([
      checkName(name),
      checkAge(age),
      checkEmail(email),
    ]).bimap(mergeErrors, ([n, a, e]): Form => ({ name: n, age: a, email: e }))

  it('builds the value when every field passes', () => {
    expect(
      validate('Ada', 36, 'ada@example.com').fold<unknown>(
        (l) => ['left', l],
        (r) => ['right', r]
      )
    ).toStrictEqual([
      'right',
      { name: 'Ada', age: 36, email: 'ada@example.com' },
    ])
  })

  it('merges every failing field, in input order', () => {
    expect(
      validate('', 36, 'nope').fold<unknown>(
        (l) => ['left', l],
        (r) => ['right', r]
      )
    ).toStrictEqual(['left', 'name is required; email needs an @'])
  })
})

describe('Either.do with sequenceAll', () => {
  class HostError extends Error {
    readonly kind = 'host'
  }
  const parsePort = (s: string): Either<string, number> =>
    /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`bad port '${s}'`)
  const checkHost = (h: string): Either<HostError, string> =>
    h.length > 0 ? Either.right(h) : Either.left(new HostError('no host'))

  const after = vi.fn()
  const address = (host: string, port: string) =>
    Either.do(function* () {
      const [p, h] = yield* Either.sequenceAll([
        parsePort(port),
        checkHost(host),
      ])
      after()
      return `${h}:${p}`
    })

  it('binds the tuple of Right values', () => {
    expect(
      address('localhost', '80').fold(
        () => 'left',
        (a) => a
      )
    ).toBe('localhost:80')
  })

  it('stops the block with every Left in the tuple', () => {
    after.mockClear()
    expect(
      address('', 'http').fold(
        (es) => es.map((e) => (e instanceof HostError ? e.message : e)),
        () => []
      )
    ).toStrictEqual(["bad port 'http'", 'no host'])
    expect(after).not.toHaveBeenCalled()
  })
})

describe('Either helpers laws', () => {
  // A view that takes any Left and Right, for as and asUnit, which change
  // the Right type.
  const rawView = (e: Either<unknown, unknown>) =>
    JSON.stringify(
      e.fold<readonly [string, unknown]>(
        (l) => ['left', l],
        (r) => ['right', r]
      )
    )
  const arbNested: fc.Arbitrary<Either<string, Either<string, number>>> =
    fc.oneof(
      arbEither.map((inner) =>
        Either.right<string, Either<string, number>>(inner)
      ),
      fc.string().map((s) => Either.left<string, Either<string, number>>(s))
    )
  const leftOf = (e: Either<unknown, unknown>) =>
    e.fold<unknown>(
      (l) => l,
      () => 'right'
    )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.property(fc.integer(), (a) => {
        expect(rawView(Either.join(Either.of(Either.of(a))))).toBe(
          rawView(Either.of(a))
        )
      })
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.property(arbNested, (mm) => {
        expect(view(Either.join(mm))).toStrictEqual(view(mm.bind((x) => x)))
      })
    )
  })

  it('join gives an outer or inner Left as the same value', async () => {
    await fc.assert(
      fc.property(fc.string(), (s) => {
        const left = { s }
        const outer = Either.left<typeof left, Either<typeof left, number>>(
          left
        )
        const inner = Either.right<typeof left, Either<typeof left, number>>(
          Either.left(left)
        )
        expect(leftOf(Either.join(outer))).toBe(left)
        expect(leftOf(Either.join(inner))).toBe(left)
      })
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.property(arbEither, fc.integer(), (m, b) => {
        expect(rawView(m.as(b))).toBe(rawView(m.map(() => b)))
        expect(rawView(m.asUnit())).toBe(rawView(m.map(() => undefined)))
      })
    )
  })

  it('as and asUnit keep a Left as the same instance', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.integer(), (s, b) => {
        const m = Either.left<{ s: string }, number>({ s })
        expect(m.as(b)).toBe(m)
        expect(m.asUnit()).toBe(m)
      })
    )
  })
})
