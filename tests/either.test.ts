import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { Either } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

const arbEither: fc.Arbitrary<Either<string, number>> = fc.oneof(
  fc.integer().map((n) => Either.right<number, string>(n)),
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
    const right = Either.right<number, string>(1)
    expect(left.isLeft()).toBe(true)
    expect(left.isRight()).toBe(false)
    expect(right.isLeft()).toBe(false)
    expect(right.isRight()).toBe(true)
  })
})

describe('Either extractors', () => {
  it('swap turns a Right into a Left holding the same value', () => {
    const swapped = Either.right<number, string>(1).swap()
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
    expect(Either.right<number, string>(7).getOrElse(fallback)).toBe(7)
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
    expect(Either.right<number, string>(2).match({ left, right })).toBe(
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
    expect(view(Either.right<number, string>(4).bind(half))).toStrictEqual([
      'right',
      2,
    ])
    expect(view(Either.right<number, string>(3).bind(half))).toStrictEqual([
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

describe('Either throw behaviour', () => {
  it('map lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Either.right<number, string>(1).map(() => {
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
      Either.right<number, string>(1).bind((): Either<string, number> => {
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
