import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { Except } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

const arbExcept: fc.Arbitrary<Except<number>> = fc.oneof(
  fc.integer().map((n) => Except.ok(n)),
  fc.string().map((s) => Except.failed<number>(new Error(s)))
)
type View = readonly ['failed', string] | readonly ['ok', number]
const view = (e: Except<number>) =>
  e.fold<View>(
    (err) => ['failed', err.message],
    (a) => ['ok', a]
  )

describe('Except laws', () => {
  itObeysMonadLaws({
    of: (a) => Except.of(a),
    arb: arbExcept,
    equals: (x, y) => JSON.stringify(view(x)) === JSON.stringify(view(y)),
  })
  itObeysDoLaws({
    of: (a) => Except.of(a),
    arb: arbExcept,
    equals: (x, y) => JSON.stringify(view(x)) === JSON.stringify(view(y)),
    do: (block) => Except.do(block),
  })
})

describe('Except branch', () => {
  it('treats an Error passed to ok as a success', () => {
    const error = new Error('x')
    const result = Except.ok(error)

    expect(result.isOk()).toBe(true)
    expect(result.isError()).toBe(false)
    expect(result.map((e) => e.message).getOrElse(() => 'failed')).toBe('x')
  })

  it('wraps a thrown non-Error in an Error that keeps it as the cause', () => {
    const result = Except.tryCatch<number>(() => {
      throw 'boom'
    })

    expect(result.isError()).toBe(true)
    expect(result.isOk()).toBe(false)
    const error = result.fold(
      (e) => e,
      () => undefined
    )
    expect(error).toBeInstanceOf(Error)
    expect(error?.cause).toBe('boom')
  })

  it('keeps a thrown Error as it is', () => {
    const thrown = new Error('bad')
    const result = Except.tryCatch<number>(() => {
      throw thrown
    })

    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(thrown)
  })

  it('treats an Error from outside Error.prototype as a failure', () => {
    const foreign = Object.create(null) as { message: string }
    foreign.message = 'from another realm'
    const result = Except.failed<number>(foreign as unknown as Error)

    expect(result.isError()).toBe(true)
    expect(result.isOk()).toBe(false)
    expect(
      result.fold(
        (e) => e.message,
        () => 'ok'
      )
    ).toBe('from another realm')
  })
})

describe('Except.match', () => {
  it('calls failed with the error for a failure', () => {
    const error = new Error('bad')
    const result = Except.failed<number>(error).match({
      failed: (e) => e,
      ok: () => undefined,
    })

    expect(result).toBe(error)
  })

  it('calls ok with the value for a success', () => {
    const result = Except.ok(2).match({
      failed: () => 0,
      ok: (n) => n * 10,
    })

    expect(result).toBe(20)
  })
})

describe('Except', () => {
  const parseNumber = (s: string): Except<number> => {
    const n = parseFloat(s)
    return isNaN(n)
      ? Except.failed(new Error(`'${s}' is not a number`))
      : Except.ok(n)
  }

  const reciprocal = (n: number): Except<number> => {
    return n === 0
      ? Except.failed(new Error('division by zero'))
      : Except.ok(1 / n)
  }

  it('should pass with correct data', () => {
    const program = parseNumber('10').bind(reciprocal)
    const expected = 'Reciprocal is 0.1'
    const result = program.fold(
      (err) => `Error: ${err.message}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })

  it('should error with invalid number', () => {
    const program = parseNumber('0').bind(reciprocal)
    const expected = 'Error: division by zero'
    const result = program.fold(
      (err) => `Error: ${err.message}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })

  it('should error with invalid data', () => {
    const program = parseNumber('a').bind(reciprocal)
    const expected = "Error: 'a' is not a number"
    const result = program.fold(
      (err) => `Error: ${err.message}`,
      (value) => `Reciprocal is ${value}`
    )
    expect(result).toStrictEqual(expected)
  })
})

describe('Except.of', () => {
  it('should return a success holding the value', () => {
    const result = Except.of(3)
    expect(result.isOk()).toBe(true)
    expect(result.getOrElse(() => 0)).toBe(3)
  })
})

describe('Except.fromNullable', () => {
  it('should return a failure from onNull for null', () => {
    const error = new Error('missing')
    const result = Except.fromNullable<number>(null, () => error)
    expect(result.isError()).toBe(true)
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(error)
  })

  it('should return a failure from onNull for undefined', () => {
    const error = new Error('missing')
    const result = Except.fromNullable<number>(undefined, () => error)
    expect(result.isError()).toBe(true)
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(error)
  })

  it('should return a success for a value, without calling onNull', () => {
    const onNull = vi.fn(() => new Error('missing'))
    const result = Except.fromNullable(0, onNull)
    expect(result.isOk()).toBe(true)
    expect(result.getOrElse(() => -1)).toBe(0)
    expect(onNull).not.toHaveBeenCalled()
  })

  it('should propagate a throw from onNull', () => {
    expect(() =>
      Except.fromNullable<number>(null, () => {
        throw new Error('onNull threw')
      })
    ).toThrow('onNull threw')
  })
})

describe('Except.getOrElse', () => {
  it('should return the value of a success without calling fallback', () => {
    const fallback = vi.fn(() => 0)
    expect(Except.ok(5).getOrElse(fallback)).toBe(5)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('should return what fallback derives from the error of a failure', () => {
    const result = Except.failed<string>(new Error('bad')).getOrElse(
      (e) => `fallback: ${e.message}`
    )
    expect(result).toBe('fallback: bad')
  })
})

describe('Except.isError and Except.isOk', () => {
  it('should report a success as ok and not an error', () => {
    const result = Except.ok(1)
    expect(result.isOk()).toBe(true)
    expect(result.isError()).toBe(false)
  })

  it('should report a failure as an error and not ok', () => {
    const result = Except.failed(new Error('bad'))
    expect(result.isOk()).toBe(false)
    expect(result.isError()).toBe(true)
  })
})

describe('Except.bind', () => {
  const half = (n: number): Except<number> =>
    n % 2 === 0 ? Except.ok(n / 2) : Except.failed(new Error('odd'))

  it('should chain a step on a success', () => {
    expect(view(Except.ok(4).bind(half))).toStrictEqual(['ok', 2])
    expect(view(Except.ok(3).bind(half))).toStrictEqual(['failed', 'odd'])
  })

  it('should pass a failure through without calling f', () => {
    const f = vi.fn(half)
    const failure = Except.failed<number>(new Error('bad'))
    expect(view(failure.bind(f))).toStrictEqual(['failed', 'bad'])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Except throw behaviour', () => {
  const boom = (): never => {
    throw new Error('boom')
  }

  it('should propagate a throw from f in map', () => {
    expect(() => Except.ok(1).map(boom)).toThrow('boom')
  })

  it('should not call f in map on a failure', () => {
    const f = vi.fn((n: number) => n + 1)
    const result = Except.failed<number>(new Error('bad')).map(f)
    expect(f).not.toHaveBeenCalled()
    expect(view(result)).toStrictEqual(['failed', 'bad'])
  })

  it('should propagate a throw from f in bind', () => {
    expect(() => Except.ok(1).bind(boom)).toThrow('boom')
  })

  it('should propagate a throw from the handler fold runs', () => {
    expect(() => Except.ok(1).fold(() => 0, boom)).toThrow('boom')
    expect(() =>
      Except.failed<number>(new Error('bad')).fold(boom, (n) => n)
    ).toThrow('boom')
  })

  it('should propagate a throw from the handler match runs', () => {
    expect(() => Except.ok(1).match({ failed: () => 0, ok: boom })).toThrow(
      'boom'
    )
    expect(() =>
      Except.failed<number>(new Error('bad')).match({
        failed: boom,
        ok: (n) => n,
      })
    ).toThrow('boom')
  })

  it('should propagate a throw from fallback in getOrElse', () => {
    expect(() =>
      Except.failed<number>(new Error('bad')).getOrElse(boom)
    ).toThrow('boom')
  })

  it('should propagate a throw from onError in tryCatch', () => {
    expect(() =>
      Except.tryCatch<number>(
        () => {
          throw new Error('effect threw')
        },
        () => {
          throw new Error('onError threw')
        }
      )
    ).toThrow('onError threw')
  })

  it('should return a failure holding what onError returns', () => {
    const mapped = new Error('mapped')
    const result = Except.tryCatch<number>(
      () => {
        throw new Error('effect threw')
      },
      () => mapped
    )
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(mapped)
  })
})

describe('Except.do', () => {
  const half = (n: number): Except<number> =>
    n % 2 === 0 ? Except.ok(n / 2) : Except.failed(new Error(`${n} is odd`))

  it('binds each ok value and returns the block result', () => {
    const result = Except.do(function* () {
      const a = yield* half(8)
      const b = yield* half(a)
      return a + b
    })
    expect(view(result)).toStrictEqual(['ok', 6])
  })

  it('stops at the first failure; code after it never runs', () => {
    const after = vi.fn()
    const result = Except.do(function* () {
      const a = yield* half(3)
      after()
      return a
    })
    expect(view(result)).toStrictEqual(['failed', '3 is odd'])
    expect(after).not.toHaveBeenCalled()
  })

  it('gives an ok of the result when the block yields nothing', () => {
    const result = Except.do(function* () {
      return 7
    })
    expect(view(result)).toStrictEqual(['ok', 7])
  })

  it('lets a throw in the block propagate from the do call', () => {
    const boom = new Error('boom')
    expect(() =>
      Except.do(function* () {
        yield* half(2)
        throw boom
      })
    ).toThrow(boom)
  })
})
