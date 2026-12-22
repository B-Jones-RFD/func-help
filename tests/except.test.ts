import { describe, it, expect, vi } from 'vitest'
import * as fc from 'fast-check'
import { Do, Either, Except } from '../src/index.js'
import { DEPTH, itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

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
    expect(result.isFailed()).toBe(false)
    expect(result.map((e) => e.message).getOrElse(() => 'failed')).toBe('x')
  })

  it('wraps a thrown non-Error in an Error that keeps it as the cause', () => {
    const result = Except.tryCatch<number>(() => {
      throw 'boom'
    })

    expect(result.isFailed()).toBe(true)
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

  it('captures a thrown value that cannot be turned into a string', () => {
    const thrown: unknown = Object.create(null)
    const result = Except.tryCatch<number>(() => {
      throw thrown
    })

    const error = result.fold(
      (e) => e,
      () => undefined
    )
    expect(error).toBeInstanceOf(Error)
    expect(error?.message).toBe('Non-Error value thrown')
    expect(error?.cause).toBe(thrown)
  })

  it('captures a thrown value whose toString throws', () => {
    const thrown = {
      toString(): string {
        throw new Error('no string')
      },
    }
    const result = Except.tryCatch<number>(() => {
      throw thrown
    })

    expect(
      result.fold(
        (e) => e.cause,
        () => undefined
      )
    ).toBe(thrown)
  })

  it('treats an Error from outside Error.prototype as a failure', () => {
    const foreign = Object.create(null) as { message: string }
    foreign.message = 'from another realm'
    const result = Except.failed<number>(foreign as unknown as Error)

    expect(result.isFailed()).toBe(true)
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
    expect(result.isFailed()).toBe(true)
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
    expect(result.isFailed()).toBe(true)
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

describe('Except.isFailed and Except.isOk', () => {
  it('should report a success as ok and not failed', () => {
    const result = Except.ok(1)
    expect(result.isOk()).toBe(true)
    expect(result.isFailed()).toBe(false)
  })

  it('should report a failure as failed and not ok', () => {
    const result = Except.failed(new Error('bad'))
    expect(result.isOk()).toBe(false)
    expect(result.isFailed()).toBe(true)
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

describe('Except.join', () => {
  it('flattens ok holding ok', () => {
    expect(view(Except.join(Except.ok(Except.ok(1))))).toStrictEqual(['ok', 1])
  })

  it('gives an outer failure with its Error itself', () => {
    const error = new Error('outer')
    const joined = Except.join(Except.failed<Except<number>>(error))
    expect(
      joined.fold<unknown>(
        (e) => e,
        () => 'ok'
      )
    ).toBe(error)
  })

  it('gives the failure that ok holds, with its Error itself', () => {
    const error = new Error('inner')
    const joined = Except.join(Except.ok(Except.failed<number>(error)))
    expect(
      joined.fold<unknown>(
        (e) => e,
        () => 'ok'
      )
    ).toBe(error)
  })
})

describe('Except.as and Except.asUnit', () => {
  const raw = (e: Except<unknown>) =>
    e.fold<readonly [string, unknown]>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )

  it('replaces an ok value', () => {
    expect(raw(Except.ok(3).as('b'))).toStrictEqual(['ok', 'b'])
    expect(raw(Except.ok(3).asUnit())).toStrictEqual(['ok', undefined])
  })

  it('keeps a failure, holding the same Error', () => {
    const error = new Error('bad')
    const failed = Except.failed<number>(error)
    expect(raw(failed.as('b'))[1]).toBe(error)
    expect(raw(failed.asUnit())[1]).toBe(error)
    expect(failed.as('b')).toBe(failed)
  })

  it('binds the replaced value in Except.do', () => {
    const prog = Except.do(function* () {
      const x = yield* Except.ok(1).as('b')
      return x
    })
    expect(raw(prog)).toStrictEqual(['ok', 'b'])
  })
})

describe('Except.mapError', () => {
  it('maps a failure', () => {
    const failure = Except.failed<number>(new Error('bad'))
    expect(
      view(failure.mapError((e) => new Error(`${e.message}!`)))
    ).toStrictEqual(['failed', 'bad!'])
  })

  it('passes a success through without calling f', () => {
    const f = vi.fn((e: Error) => e)
    expect(view(Except.ok(3).mapError(f))).toStrictEqual(['ok', 3])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Except.catchError', () => {
  it('passes a success through without calling the handler', () => {
    const handler = vi.fn(() => Except.ok(0))
    expect(view(Except.ok(5).catchError(handler))).toStrictEqual(['ok', 5])
    expect(handler).not.toHaveBeenCalled()
  })

  it('replaces a failure with the success the handler returns', () => {
    const error = new Error('bad')
    const handler = vi.fn((e: Error) => Except.ok(e.message.length))
    expect(
      view(Except.failed<number>(error).catchError(handler))
    ).toStrictEqual(['ok', 3])
    expect(handler).toHaveBeenCalledWith(error)
  })

  it('replaces a failure with the failure the handler returns', () => {
    expect(
      view(
        Except.failed<number>(new Error('bad')).catchError((e) =>
          Except.failed(new Error(`${e.message}!`))
        )
      )
    ).toStrictEqual(['failed', 'bad!'])
  })
})

describe('Except.tap', () => {
  it('calls f with the value and keeps the value', () => {
    const f = vi.fn()
    expect(view(Except.ok(7).tap(f))).toStrictEqual(['ok', 7])
    expect(f).toHaveBeenCalledWith(7)
  })

  it('passes a failure through without calling f', () => {
    const f = vi.fn()
    expect(view(Except.failed<number>(new Error('bad')).tap(f))).toStrictEqual([
      'failed',
      'bad',
    ])
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Except.fromEither', () => {
  it('turns a Right into a success', () => {
    expect(
      view(Except.fromEither(Either.right<Error, number>(4)))
    ).toStrictEqual(['ok', 4])
  })

  it('turns a Left into a failure holding the same Error', () => {
    const error = new TypeError('bad')
    const result = Except.fromEither(Either.left<TypeError, number>(error))
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(error)
  })
})

describe('Except.toEither', () => {
  it('turns a success into a Right', () => {
    expect(
      Except.ok(4)
        .toEither()
        .fold<number | undefined>(
          () => undefined,
          (n) => n
        )
    ).toBe(4)
  })

  it('turns a failure into a Left holding the same Error', () => {
    const error = new Error('bad')
    expect(
      Except.failed<number>(error)
        .toEither()
        .fold(
          (e) => e,
          () => undefined
        )
    ).toBe(error)
  })
})

describe('Except throw behaviour', () => {
  const boom = (): never => {
    throw new Error('boom')
  }

  it('should propagate a throw from f in tap', () => {
    expect(() => Except.ok(1).tap(boom)).toThrow('boom')
  })

  it('should propagate a throw from f in mapError', () => {
    expect(() => Except.failed(new Error('bad')).mapError(boom)).toThrow('boom')
  })

  it('should propagate a throw from the handler in catchError', () => {
    expect(() =>
      Except.failed<number>(new Error('bad')).catchError(boom)
    ).toThrow('boom')
  })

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

describe('Except.do at depth', () => {
  it('runs a loop that yields DEPTH times', () => {
    const result = Except.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++) sum += yield* Except.ok(1)
      return sum
    })
    expect(view(result)).toStrictEqual(['ok', DEPTH])
  })

  it('gives a failure yielded after DEPTH steps, holding the same Error', () => {
    const error = new Error('stopped')
    let sum = 0
    const result = Except.do(function* () {
      for (let i = 0; i < DEPTH; i++) sum += yield* Except.ok(1)
      yield* Except.failed(error)
      return sum
    })
    expect(
      result.fold<unknown>(
        (e) => e,
        (a) => a
      )
    ).toBe(error)
    expect(sum).toBe(DEPTH)
  })

  it('lets a throw after DEPTH steps propagate from the do call', () => {
    const boom = new Error('boom')
    let caught: unknown
    try {
      Except.do(function* () {
        for (let i = 0; i < DEPTH; i++) yield* Except.ok(1)
        throw boom
      })
    } catch (e) {
      caught = e
    }
    // toBe, so a stack overflow can't pass as the expected throw.
    expect(caught).toBe(boom)
  })
})

describe('Except.do steps', () => {
  it('throws a TypeError when the block yields a monad of another kind', () => {
    // Only a cast can reach this: the types reject the block.
    const foreign = Either.of(1) as unknown as Except<number>
    expect(() =>
      Except.do(function* () {
        return yield* foreign
      })
    ).toThrow(new TypeError('Except.do: the block must yield Excepts'))
  })

  it('does not run a catch or finally around a yielded failure', () => {
    const caught = vi.fn()
    const cleanup = vi.fn()
    const result = Except.do(function* () {
      try {
        return yield* Except.failed<number>(new Error('stop'))
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    expect(view(result)).toStrictEqual(['failed', 'stop'])
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
  })

  it('gives what Do.run gives over Except.of, in the same number of steps', async () => {
    await fc.assert(
      fc.property(fc.array(arbExcept), (items) => {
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
        const result = Except.do(own.block)
        const expected = Do.run(Except.of, generic.block) as Except<number>
        expect(view(result)).toStrictEqual(view(expected))
        expect(own.steps()).toBe(generic.steps())
      })
    )
  })
})

describe('Except failure-side laws', () => {
  const arbHandler = fc.func<[Error], Except<number>>(arbExcept)
  const arbEitherError: fc.Arbitrary<Either<Error, number>> = fc.oneof(
    fc.integer().map((n) => Either.right<Error, number>(n)),
    fc.string().map((s) => Either.left<Error, number>(new Error(s)))
  )
  type EitherView = readonly ['left', string] | readonly ['right', number]
  const viewEither = (e: Either<Error, number>) =>
    e.fold<EitherView>(
      (err) => ['left', err.message],
      (a) => ['right', a]
    )

  it('mapError(id) is the identity', async () => {
    await fc.assert(
      fc.property(arbExcept, (x) => {
        expect(view(x.mapError((e) => e))).toStrictEqual(view(x))
      })
    )
  })

  it('tap with a no-op is the identity', async () => {
    await fc.assert(
      fc.property(arbExcept, (x) => {
        expect(view(x.tap(() => {}))).toStrictEqual(view(x))
      })
    )
  })

  it('catchError on a failure is the handler applied to the error', async () => {
    await fc.assert(
      fc.property(fc.string(), arbHandler, (message, h) => {
        const error = new Error(message)
        expect(view(Except.failed<number>(error).catchError(h))).toStrictEqual(
          view(h(error))
        )
      })
    )
  })

  it('catchError on a success is the success', async () => {
    await fc.assert(
      fc.property(fc.integer(), arbHandler, (a, h) => {
        expect(view(Except.ok(a).catchError(h))).toStrictEqual(['ok', a])
      })
    )
  })

  it('fromEither(x.toEither()) is x', async () => {
    await fc.assert(
      fc.property(arbExcept, (x) => {
        expect(view(Except.fromEither(x.toEither()))).toStrictEqual(view(x))
      })
    )
  })

  it('fromEither(e).toEither() is e', async () => {
    await fc.assert(
      fc.property(arbEitherError, (e) => {
        expect(viewEither(Except.fromEither(e).toEither())).toStrictEqual(
          viewEither(e)
        )
      })
    )
  })
})

describe('Except.traverse', () => {
  type ListView = readonly ['failed', string] | readonly ['ok', number[]]
  const viewList = (e: Except<number[]>) =>
    e.fold<ListView>(
      (err) => ['failed', err.message],
      (a) => ['ok', a]
    )
  const parse = (s: string): Except<number> =>
    /^\d+$/.test(s)
      ? Except.ok(Number(s))
      : Except.failed(new Error(`bad '${s}'`))

  it('gives ok [] for an empty array', () => {
    expect(viewList(Except.traverse([], parse))).toStrictEqual(['ok', []])
  })

  it('collects the values in input order, passing each index', () => {
    const f = vi.fn(parse)
    expect(viewList(Except.traverse(['3', '1', '2'], f))).toStrictEqual([
      'ok',
      [3, 1, 2],
    ])
    expect(f.mock.calls).toStrictEqual([
      ['3', 0],
      ['1', 1],
      ['2', 2],
    ])
  })

  it('stops at the first failure; f is not called for later items', () => {
    const f = vi.fn(parse)
    expect(viewList(Except.traverse(['1', 'x', '3', 'y'], f))).toStrictEqual([
      'failed',
      "bad 'x'",
    ])
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('returns the failure holding the same Error', () => {
    const error = new Error('bad')
    const result = Except.traverse([1, 2], (n) =>
      n === 2 ? Except.failed<number>(error) : Except.ok(n)
    )
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(error)
  })

  it('lets a throw from f propagate from the call', () => {
    const boom = new Error('boom')
    expect(() =>
      Except.traverse(['1'], (): Except<number> => {
        throw boom
      })
    ).toThrow(boom)
  })
})

describe('Except.sequence', () => {
  type ListView = readonly ['failed', string] | readonly ['ok', number[]]
  const viewList = (e: Except<number[]>) =>
    e.fold<ListView>(
      (err) => ['failed', err.message],
      (a) => ['ok', a]
    )

  it('gives ok [] for an empty array', () => {
    const items: Except<number>[] = []
    expect(viewList(Except.sequence(items))).toStrictEqual(['ok', []])
  })

  it('collects the values in input order', () => {
    const items: Except<number>[] = [Except.ok(3), Except.ok(1), Except.ok(2)]
    expect(viewList(Except.sequence(items))).toStrictEqual(['ok', [3, 1, 2]])
  })

  it('gives the first failure', () => {
    const items: Except<number>[] = [
      Except.ok(1),
      Except.failed(new Error('first')),
      Except.failed(new Error('second')),
    ]
    expect(viewList(Except.sequence(items))).toStrictEqual(['failed', 'first'])
  })

  it('collects a tuple of mixed values into a tuple', () => {
    expect(
      Except.sequence([Except.ok('localhost'), Except.ok(8080)]).fold<
        readonly unknown[]
      >(
        (e) => ['failed', e.message],
        (a) => a
      )
    ).toStrictEqual(['localhost', 8080])
  })
})

describe('Except many-values laws', () => {
  type ListView = readonly ['failed', string] | readonly ['ok', number[]]
  const viewList = (e: Except<number[]>) =>
    e.fold<ListView>(
      (err) => ['failed', err.message],
      (a) => ['ok', a]
    )
  const arbF = fc.func<[number, number], Except<number>>(arbExcept)

  it('traverse(xs, f) is sequence(xs.map(f))', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer()), arbF, (xs, f) => {
        expect(viewList(Except.traverse(xs, f))).toStrictEqual(
          viewList(Except.sequence(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })
})

describe('Except helpers laws', () => {
  // A view that takes any ok value, for as and asUnit, which change its type.
  const rawView = (e: Except<unknown>) =>
    JSON.stringify(
      e.fold<readonly [string, unknown]>(
        (err) => ['failed', err.message],
        (a) => ['ok', a]
      )
    )
  const errorOf = (e: Except<unknown>) =>
    e.fold<unknown>(
      (err) => err,
      () => 'ok'
    )
  const arbNested: fc.Arbitrary<Except<Except<number>>> = fc.oneof(
    arbExcept.map((inner) => Except.ok(inner)),
    fc.string().map((s) => Except.failed<Except<number>>(new Error(s)))
  )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.property(fc.integer(), (a) => {
        expect(view(Except.join(Except.of(Except.of(a))))).toStrictEqual(
          view(Except.of(a))
        )
      })
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.property(arbNested, (mm) => {
        expect(view(Except.join(mm))).toStrictEqual(view(mm.bind((x) => x)))
      })
    )
  })

  it('join gives an outer or inner failure with the same Error', async () => {
    await fc.assert(
      fc.property(fc.string(), (s) => {
        const error = new Error(s)
        expect(errorOf(Except.join(Except.failed<Except<number>>(error)))).toBe(
          error
        )
        expect(errorOf(Except.join(Except.ok(Except.failed(error))))).toBe(
          error
        )
      })
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.property(arbExcept, fc.integer(), (m, b) => {
        expect(rawView(m.as(b))).toBe(rawView(m.map(() => b)))
        expect(rawView(m.asUnit())).toBe(rawView(m.map(() => undefined)))
      })
    )
  })

  it('as and asUnit keep a failure, holding the same Error', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.integer(), (s, b) => {
        const error = new Error(s)
        const m = Except.failed<number>(error)
        expect(errorOf(m.as(b))).toBe(error)
        expect(errorOf(m.asUnit())).toBe(error)
      })
    )
  })
})
