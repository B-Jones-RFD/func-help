import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fc from 'fast-check'
import { type Unit, Except, IO, State } from '../src/index.js'
import { DEPTH, itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

describe('IO', () => {
  const spyOnLog = () =>
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
  let consoleMock: ReturnType<typeof spyOnLog>

  beforeEach(() => {
    consoleMock = spyOnLog()
  })

  afterEach(() => {
    consoleMock.mockRestore()
  })

  const now: IO<Date> = IO.from(() => new Date())
  const putStrLn = (msg: string): IO<Unit> =>
    IO.from(() => {
      console.log(msg)
    })

  const showTime: IO<Unit> = now
    .map((date) => date.toISOString())
    .bind(putStrLn)

  it('should pass with correct data', () => {
    showTime.run()
    expect(consoleMock).toBeCalledTimes(1)
  })
})

const arbIO: fc.Arbitrary<IO<number>> = fc.oneof(
  fc.integer().map((n) => IO.of(n)),
  fc.integer().map((n) => IO.from(() => n))
)

// Runs an IO and gives back what it threw, failing the test if it didn't.
const thrownBy = (io: IO<unknown>): unknown => {
  try {
    io.run()
  } catch (e) {
    return e
  }
  throw new Error('expected run() to throw')
}

describe('IO laws', () => {
  itObeysMonadLaws({
    of: (n) => IO.of(n),
    arb: arbIO,
    equals: (x, y) => x.run() === y.run(),
  })
  itObeysDoLaws({
    of: (n) => IO.of(n),
    arb: arbIO,
    equals: (x, y) => x.run() === y.run(),
    do: (block) => IO.do(block),
  })
})

describe('IO laziness', () => {
  it('should not run the effect when built with from', () => {
    const effect = vi.fn(() => 1)
    IO.from(effect)
    expect(effect).not.toHaveBeenCalled()
  })

  it('should not run the effect or f when built with map', () => {
    const effect = vi.fn(() => 1)
    const f = vi.fn((n: number) => n + 1)
    IO.from(effect).map(f)
    expect(effect).not.toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
  })

  it('should not run the effect or f when built with bind', () => {
    const effect = vi.fn(() => 1)
    const inner = vi.fn(() => 2)
    const f = vi.fn(() => IO.from(inner))
    IO.from(effect).bind(f)
    expect(effect).not.toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
    expect(inner).not.toHaveBeenCalled()
  })

  it('should not run the effect or side effect when built with tap', () => {
    const effect = vi.fn(() => 1)
    const sideEffect = vi.fn()
    IO.from(effect).tap(sideEffect)
    expect(effect).not.toHaveBeenCalled()
    expect(sideEffect).not.toHaveBeenCalled()
  })

  it('should run every effect in a chain once per run', () => {
    const effect = vi.fn(() => 1)
    const f = vi.fn((n: number) => n + 1)
    const inner = vi.fn(() => 10)
    const k = vi.fn((n: number) => IO.from(inner).map((m) => m + n))
    const sideEffect = vi.fn()
    const io = IO.from(effect).map(f).bind(k).tap(sideEffect)

    expect(io.run()).toBe(12)
    for (const fn of [effect, f, k, inner, sideEffect]) {
      expect(fn).toHaveBeenCalledTimes(1)
    }

    expect(io.run()).toBe(12)
    for (const fn of [effect, f, k, inner, sideEffect]) {
      expect(fn).toHaveBeenCalledTimes(2)
    }
  })

  it('should run the effect again on each run and return its latest result', () => {
    let count = 0
    const io = IO.from(() => ++count)
    expect(io.run()).toBe(1)
    expect(io.run()).toBe(2)
  })
})

describe('IO.of', () => {
  it('should return the value from run', () => {
    expect(IO.of(42).run()).toBe(42)
  })

  it('should return the same reference on each run', () => {
    const value = { a: 1 }
    const io = IO.of(value)
    expect(io.run()).toBe(value)
    expect(io.run()).toBe(value)
  })
})

describe('IO.map', () => {
  it('should apply f to the value', () => {
    expect(
      IO.of(2)
        .map((n) => n * 3)
        .run()
    ).toBe(6)
  })
})

describe('IO.bind', () => {
  it('should run the IO that f returns', () => {
    expect(
      IO.of(2)
        .bind((n) => IO.from(() => n + 5))
        .run()
    ).toBe(7)
  })

  it('should pass the value to f', () => {
    expect(
      IO.of(2)
        .bind((n) => IO.of(`n=${n}`))
        .run()
    ).toBe('n=2')
  })

  it('should not run anything until run', () => {
    const effect = vi.fn(() => 1)
    const f = vi.fn((n: number) => IO.of(n))
    const io = IO.from(effect).bind(f)
    expect(effect).not.toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
    expect(io.run()).toBe(1)
    expect(f).toHaveBeenCalledWith(1)
  })
})

describe('IO.join', () => {
  it('runs the outer effect, then the inner one, on every run', () => {
    const log: string[] = []
    const nested = IO.from(() => {
      log.push('outer')
      return IO.from(() => {
        log.push('inner')
        return 3
      })
    })
    const joined = IO.join(nested)
    expect(joined.run()).toBe(3)
    expect(joined.run()).toBe(3)
    expect(log).toStrictEqual(['outer', 'inner', 'outer', 'inner'])
  })

  it('runs nothing when built', () => {
    const effect = vi.fn(() => IO.of(1))
    IO.join(IO.from(effect))
    expect(effect).not.toHaveBeenCalled()
  })

  it('throws an error from the inner IO from run', () => {
    const error = new Error('inner')
    const joined = IO.join(IO.of(IO.failed<number>(error)))
    expect(thrownBy(joined)).toBe(error)
  })
})

describe('IO.as and IO.asUnit', () => {
  it('runs the effect once per run and produces the new value', () => {
    const effect = vi.fn(() => 3)
    const io = IO.from(effect)
    expect(io.as('b').run()).toBe('b')
    expect(io.asUnit().run()).toBeUndefined()
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('throws an error from the effect itself from run', () => {
    const error = new Error('boom')
    expect(thrownBy(IO.failed<number>(error).as('b'))).toBe(error)
    expect(thrownBy(IO.failed<number>(error).asUnit())).toBe(error)
  })

  it('binds the replaced value in IO.do, after the effect runs', () => {
    const effect = vi.fn(() => 3)
    const prog = IO.do(function* () {
      const x = yield* IO.from(effect).as('b')
      return x
    })
    expect(prog.run()).toBe('b')
    expect(effect).toHaveBeenCalledTimes(1)
  })
})

describe('IO.tap', () => {
  it('should pass the value to the side effect and keep the result', () => {
    const sideEffect = vi.fn((n: number) => n * 100)
    const result = IO.of(5).tap(sideEffect).run()
    expect(sideEffect).toHaveBeenCalledTimes(1)
    expect(sideEffect).toHaveBeenCalledWith(5)
    expect(result).toBe(5)
  })

  it('should keep the same reference as the original value', () => {
    const value = { a: 1 }
    expect(
      IO.of(value)
        .tap(() => undefined)
        .run()
    ).toBe(value)
  })
})

describe('IO.attempt', () => {
  const error = new Error('boom')
  const throwing = (): never => {
    throw error
  }
  type View = readonly ['failed', unknown] | readonly ['ok', number]
  const view = (e: Except<number>) =>
    e.fold<View>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )

  it('gives ok holding the value when nothing throws', () => {
    expect(view(IO.of(3).attempt().run())).toStrictEqual(['ok', 3])
  })

  it('captures a throw from the effect', () => {
    const io = IO.from<number>(throwing).attempt()
    expect(() => io.run()).not.toThrow()
    expect(view(io.run())).toStrictEqual(['failed', error])
  })

  it('captures a throw from a map function', () => {
    const io = IO.of(1).map<number>(throwing).attempt()
    expect(view(io.run())).toStrictEqual(['failed', error])
  })

  it('captures a throw from a bind step', () => {
    const io = IO.of(1)
      .bind((): IO<number> => throwing())
      .attempt()
    expect(view(io.run())).toStrictEqual(['failed', error])
  })

  it('captures a throw from a tap side effect', () => {
    const io = IO.of(1).tap(throwing).attempt()
    expect(view(io.run())).toStrictEqual(['failed', error])
  })

  it('wraps a thrown non-Error with the original as cause', () => {
    const result = IO.from<number>(() => {
      throw 'boom'
    })
      .attempt()
      .run()
    const caught = result.fold(
      (e) => e,
      () => undefined
    )
    expect(caught).toBeInstanceOf(Error)
    expect(caught?.cause).toBe('boom')
  })

  it('captures a thrown value that cannot be turned into a string', () => {
    const thrown: unknown = Object.create(null)
    const result = IO.from<number>(() => {
      throw thrown
    })
      .attempt()
      .run()
    expect(
      result.fold(
        (e) => e.cause,
        () => undefined
      )
    ).toBe(thrown)
  })

  it('runs nothing until run, and runs the effect again on each run', () => {
    const effect = vi.fn(() => 1)
    const io = IO.from(effect).attempt()
    expect(effect).not.toHaveBeenCalled()
    io.run()
    io.run()
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('does not capture a throw from a function chained after it', () => {
    const io = IO.of(1).attempt().map(throwing)
    expect(() => io.run()).toThrow(error)
  })
})

describe('IO throws', () => {
  const error = new Error('boom')
  const throwing = (): never => {
    throw error
  }

  it('should throw from run, not from from, when the effect throws', () => {
    const io = IO.from(throwing)
    expect(() => io.run()).toThrow(error)
  })

  it('should throw from run, not from map, when f throws', () => {
    const io = IO.of(1).map(throwing)
    expect(() => io.run()).toThrow(error)
  })

  it('should throw from run, not from bind, when f throws', () => {
    const io = IO.of(1).bind((): IO<number> => throwing())
    expect(() => io.run()).toThrow(error)
  })

  it('should throw from run, not from tap, when the side effect throws', () => {
    const io = IO.of(1).tap(throwing)
    expect(() => io.run()).toThrow(error)
  })

  it('should not run later steps after a throw', () => {
    const f = vi.fn((n: number) => n)
    const io = IO.from(throwing).map(f)
    expect(() => io.run()).toThrow(error)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('IO.do', () => {
  it('runs nothing until run', () => {
    const beforeFirstYield = vi.fn()
    const effect = vi.fn(() => 1)
    const prog = IO.do(function* () {
      beforeFirstYield()
      return yield* IO.from(effect)
    })
    expect(beforeFirstYield).not.toHaveBeenCalled()
    expect(effect).not.toHaveBeenCalled()
    expect(prog.run()).toBe(1)
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('gives the same result and repeats the effects on every run', () => {
    const effect = vi.fn(() => 2)
    const prog = IO.do(function* () {
      const a = yield* IO.of(1)
      const b = yield* IO.from(effect)
      return a + b
    })
    expect(prog.run()).toBe(3)
    expect(prog.run()).toBe(3)
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('throws a block error from run, not from the do call', () => {
    const boom = new Error('boom')
    const prog = IO.do(function* () {
      yield* IO.of(1)
      throw boom
    })
    expect(() => prog.run()).toThrow(boom)
  })
})

describe('IO.do with a step that throws', () => {
  it('does not run a catch or finally around a step that throws', () => {
    const error = new Error('boom')
    const caught = vi.fn()
    const cleanup = vi.fn()
    const program = IO.do(function* () {
      try {
        return yield* IO.failed<number>(error)
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    expect(thrownBy(program)).toBe(error)
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
  })
})

describe('IO.attempt with a promise', () => {
  it('gives ok holding the promise itself, and does not capture its rejection', async () => {
    const error = new Error('later')
    const rejected = Promise.reject(error)
    const result = IO.from(() => rejected)
      .attempt()
      .run()
    expect(
      result.fold<unknown>(
        (e) => e,
        (a) => a
      )
    ).toBe(rejected)
    await expect(rejected).rejects.toBe(error)
  })
})

describe('IO.do with attempt', () => {
  it('binds the Except that attempt produces, and keeps a throw inside run', () => {
    const boom = new Error('boom')
    const failing = IO.from((): number => {
      throw boom
    })
    const prog = IO.do(function* () {
      const result = yield* failing.attempt()
      return result.fold(
        (e) => e.message,
        (n) => String(n)
      )
    })
    expect(() => prog.run()).not.toThrow()
    expect(prog.run()).toBe('boom')
  })
})

describe('IO.fromExcept', () => {
  it('gives the ok value from run', () => {
    expect(IO.fromExcept(Except.ok(5)).run()).toBe(5)
  })

  it("throws the failure's Error itself from run", () => {
    const error = new Error('bad')
    expect(thrownBy(IO.fromExcept(Except.failed<number>(error)))).toBe(error)
  })

  it('throws nothing and calls nothing when built', () => {
    const error = new Error('bad')
    const failed = Except.failed<number>(error)
    const fold = vi.spyOn(failed, 'fold')
    expect(() => IO.fromExcept(failed)).not.toThrow()
    expect(fold).not.toHaveBeenCalled()
  })

  it('throws again on every run', () => {
    const error = new Error('bad')
    const io = IO.fromExcept(Except.failed<number>(error))
    expect(thrownBy(io)).toBe(error)
    expect(thrownBy(io)).toBe(error)
  })

  it('gives back a failed Except holding the same Error through attempt', () => {
    const error = new Error('bad')
    const result = IO.fromExcept(Except.failed<number>(error)).attempt().run()
    expect(
      result.fold<unknown>(
        (e) => e,
        () => 'ok'
      )
    ).toBe(error)
  })
})

describe('IO.failed', () => {
  it("doesn't throw when built", () => {
    expect(() => IO.failed(new Error('boom'))).not.toThrow()
  })

  it('throws the error itself from run, on every run', () => {
    const error = new Error('boom')
    const io = IO.failed<number>(error)
    expect(thrownBy(io)).toBe(error)
    expect(thrownBy(io)).toBe(error)
  })

  it('gives a failed Except holding the error through attempt', () => {
    const error = new Error('boom')
    const result = IO.failed<number>(error).attempt().run()
    expect(
      result.fold<unknown>(
        (e) => e,
        () => 'ok'
      )
    ).toBe(error)
  })

  it("doesn't call a map chained after it", () => {
    const f = vi.fn((n: number) => n + 1)
    const io = IO.failed<number>(new Error('boom')).map(f)
    expect(() => io.run()).toThrow()
    expect(f).not.toHaveBeenCalled()
  })
})

describe('IO.do with failed', () => {
  it('throws the error from run, not from the do call, and skips later steps', () => {
    const error = new Error('stop')
    const later = vi.fn(() => 1)
    const program = (stop: boolean) =>
      IO.do(function* () {
        const a = yield* IO.of(1)
        if (stop) yield* IO.failed(error)
        const b = yield* IO.from(later)
        return a + b
      })
    const failing = program(true)
    expect(thrownBy(failing)).toBe(error)
    expect(later).not.toHaveBeenCalled()
    expect(program(false).run()).toBe(2)
  })
})

describe('IO.traverse', () => {
  it('gives [] for an empty array', () => {
    expect(IO.traverse([], (n: number) => IO.of(n)).run()).toStrictEqual([])
  })

  it('runs the items in input order and keeps the results in order', () => {
    const log: string[] = []
    const io = IO.traverse(['a', 'b', 'c'], (s, i) =>
      IO.from(() => {
        log.push(s)
        return `${s}${i}`
      })
    )
    expect(io.run()).toStrictEqual(['a0', 'b1', 'c2'])
    expect(log).toStrictEqual(['a', 'b', 'c'])
  })

  it('calls neither f nor any effect until run, and repeats on each run', () => {
    const effect = vi.fn((n: number) => n)
    const f = vi.fn((n: number) => IO.from(() => effect(n)))
    const io = IO.traverse([1, 2], f)
    expect(f).not.toHaveBeenCalled()
    expect(effect).not.toHaveBeenCalled()
    io.run()
    io.run()
    expect(f).toHaveBeenCalledTimes(4)
    expect(effect).toHaveBeenCalledTimes(4)
  })

  it('throws from run and runs no later item', () => {
    const boom = new Error('boom')
    const later = vi.fn(() => 3)
    const io = IO.traverse([0, 1, 2], (n) =>
      n === 1
        ? IO.from((): number => {
            throw boom
          })
        : IO.from(n === 2 ? later : () => n)
    )
    expect(() => io.run()).toThrow(boom)
    expect(later).not.toHaveBeenCalled()
  })

  it('copies the array when built', () => {
    const items = [1, 2]
    const io = IO.traverse(items, (n) => IO.of(n))
    items.push(3)
    expect(io.run()).toStrictEqual([1, 2])
  })
})

describe('IO.sequence', () => {
  it('gives [] for an empty array', () => {
    const items: IO<number>[] = []
    expect(IO.sequence(items).run()).toStrictEqual([])
  })

  it('runs the IOs in order and keeps the results in order', () => {
    const log: number[] = []
    const step = (n: number) =>
      IO.from(() => {
        log.push(n)
        return n
      })
    const items: IO<number>[] = [step(3), step(1), step(2)]
    expect(IO.sequence(items).run()).toStrictEqual([3, 1, 2])
    expect(log).toStrictEqual([3, 1, 2])
  })

  it('runs nothing until run, and every item again on each run', () => {
    const effect = vi.fn(() => 1)
    const io = IO.sequence([IO.from(effect), IO.from(effect)])
    expect(effect).not.toHaveBeenCalled()
    io.run()
    io.run()
    expect(effect).toHaveBeenCalledTimes(4)
  })

  it('collects a tuple of mixed values into a tuple', () => {
    expect(
      IO.sequence([IO.of('localhost'), IO.from(() => 8080)]).run()
    ).toStrictEqual(['localhost', 8080])
  })
})

describe('IO many-values laws', () => {
  type RunView = readonly ['threw', string] | readonly ['ok', number[]]
  const runView = (io: IO<number[]>): RunView => {
    try {
      return ['ok', io.run()]
    } catch (e) {
      return ['threw', (e as Error).message]
    }
  }
  const arbIOOrThrow: fc.Arbitrary<IO<number>> = fc.oneof(
    arbIO,
    fc.string().map((s) =>
      IO.from<number>(() => {
        throw new Error(s)
      })
    )
  )
  const arbF = fc.func<[number, number], IO<number>>(arbIOOrThrow)

  it('traverse(xs, f) is sequence(xs.map(f))', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer()), arbF, (xs, f) => {
        expect(runView(IO.traverse(xs, f))).toStrictEqual(
          runView(IO.sequence(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })
})

describe('IO at depth', () => {
  const countdown = (n: number): IO<number> =>
    n === 0 ? IO.of(0) : IO.of(n).bind(() => countdown(n - 1))
  const countup = (n: number): IO<number> =>
    n === 0 ? IO.of(0) : IO.of(n).bind(() => countup(n - 1).map((k) => k + 1))

  it('runs a recursive bind loop DEPTH deep', () => {
    expect(countdown(DEPTH).run()).toBe(0)
    expect(countup(DEPTH).run()).toBe(DEPTH)
  })

  it('runs DEPTH chained maps', () => {
    let io = IO.of(0)
    for (let i = 0; i < DEPTH; i++) io = io.map((n) => n + 1)
    expect(io.run()).toBe(DEPTH)
  })

  it('runs DEPTH chained binds built in a loop', () => {
    let io = IO.of(0)
    for (let i = 0; i < DEPTH; i++) io = io.bind((n) => IO.of(n + 1))
    expect(io.run()).toBe(DEPTH)
  })

  it('runs DEPTH chained taps, calling each once', () => {
    let calls = 0
    let io = IO.of('a')
    for (let i = 0; i < DEPTH; i++)
      io = io.tap(() => {
        calls++
      })
    expect(io.run()).toBe('a')
    expect(calls).toBe(DEPTH)
  })

  it('runs an IO.do block that yields DEPTH times', () => {
    const io = IO.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++) sum += yield* IO.of(1)
      return sum
    })
    expect(io.run()).toBe(DEPTH)
  })

  it('runs a recursive IO.do loop DEPTH deep', () => {
    const loop = (n: number): IO<number> =>
      IO.do(function* () {
        if (n === 0) return 0
        const rest = yield* loop(n - 1)
        return rest + 1
      })
    expect(loop(DEPTH).run()).toBe(DEPTH)
  })

  it('runs nothing while a deep chain is built, and every step again on each run', () => {
    let effects = 0
    let steps = 0
    let io = IO.from(() => {
      effects++
      return 0
    })
    for (let i = 0; i < DEPTH; i++)
      io = io.map((n) => {
        steps++
        return n + 1
      })
    expect(effects).toBe(0)
    expect(steps).toBe(0)
    io.run()
    io.run()
    expect(effects).toBe(2)
    expect(steps).toBe(2 * DEPTH)
  })

  describe('when the bottom of a deep loop throws', () => {
    const error = new Error('boom')
    const throwing = (): never => {
      throw error
    }
    const loop = (n: number): IO<number> =>
      n === 0 ? IO.from(throwing) : IO.of(n).bind(() => loop(n - 1))

    it('throws the same error object from run', () => {
      let caught: unknown
      try {
        loop(DEPTH).run()
      } catch (e) {
        caught = e
      }
      expect(caught).toBe(error)
    })

    it('lets attempt capture it', () => {
      const result = loop(DEPTH).attempt().run()
      expect(
        result.fold(
          (e) => e,
          () => undefined
        )
      ).toBe(error)
    })
  })
})

describe('IO.bind with a monad of another kind', () => {
  it('throws a TypeError from run when a bind step returns something other than an IO', () => {
    const io = IO.of(1).bind(() => State.of(2) as unknown as IO<number>)
    expect(() => io.run()).toThrow(
      new TypeError('IO#bind: f must return an IO')
    )
  })
})

describe('IO.attempt at depth', () => {
  const error = new Error('boom')
  const throwing = (): never => {
    throw error
  }
  type View = readonly ['failed', unknown] | readonly ['ok', unknown]
  const view = (e: Except<unknown>) =>
    e.fold<View>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )

  it('runs a recursive loop with attempt at every step DEPTH deep, and a throw at the bottom comes back failed under DEPTH ok layers', () => {
    const loop = (n: number): IO<Except<unknown>> => {
      const io: IO<unknown> =
        n === 0 ? IO.from(throwing) : IO.of(n).bind(() => loop(n - 1))
      return io.attempt()
    }
    let layer = view(loop(DEPTH).run())
    let okLayers = 0
    while (layer[0] === 'ok') {
      okLayers++
      layer = view(layer[1] as Except<unknown>)
    }
    expect(okLayers).toBe(DEPTH)
    expect(layer[1]).toBe(error)
  })

  it('runs a chain of DEPTH map(…).attempt() steps', () => {
    let io: IO<number> = IO.of(0)
    for (let i = 0; i < DEPTH; i++)
      io = io
        .map((n) => n + 1)
        .attempt()
        .map((e) =>
          e.fold(
            () => -1,
            (n) => n
          )
        )
    expect(io.run()).toBe(DEPTH)
  })

  it('lets the innermost of nested attempts catch', () => {
    const io = IO.of(1).map(throwing).attempt().map(view).attempt()
    expect(view(io.run())).toStrictEqual(['ok', ['failed', error]])
  })

  it('carries on with the steps after an attempt once it captures a throw', () => {
    const io = IO.from(throwing).attempt().map(view)
    expect(io.run()).toStrictEqual(['failed', error])
  })
})

describe('IO.traverse and IO.sequence at depth', () => {
  it('runs a loop that recurses through IO.traverse DEPTH deep', () => {
    const page = (n: number): IO<number> =>
      n === 0
        ? IO.of(0)
        : IO.traverse([n], () => page(n - 1)).map((xs) => (xs[0] as number) + 1)
    expect(page(DEPTH).run()).toBe(DEPTH)
  })

  it('runs a loop that recurses through IO.sequence DEPTH deep', () => {
    const page = (n: number): IO<number> =>
      n === 0
        ? IO.of(0)
        : IO.sequence([IO.of(n).bind(() => page(n - 1))]).map(([x]) => x + 1)
    expect(page(DEPTH).run()).toBe(DEPTH)
  })

  it('traverses DEPTH items in order', () => {
    const items = Array.from({ length: DEPTH }, (_, i) => i)
    expect(IO.traverse(items, (i) => IO.of(i)).run()).toStrictEqual(items)
  })
})

describe('IO helpers laws', () => {
  const arbNested: fc.Arbitrary<IO<IO<number>>> = fc.oneof(
    arbIO.map((inner) => IO.of(inner)),
    arbIO.map((inner) => IO.from(() => inner))
  )
  const arbExcept: fc.Arbitrary<Except<number>> = fc.oneof(
    fc.integer().map((n) => Except.ok(n)),
    fc.string().map((s) => Except.failed<number>(new Error(s)))
  )
  // The tag and the value or Error itself, so Errors compare by identity.
  const parts = (e: Except<number>) =>
    e.fold<readonly [string, unknown]>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.property(fc.integer(), (a) => {
        expect(IO.join(IO.of(IO.of(a))).run()).toBe(IO.of(a).run())
      })
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.property(arbNested, (mm) => {
        expect(IO.join(mm).run()).toBe(mm.bind((x) => x).run())
      })
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.property(arbIO, fc.integer(), (m, b) => {
        expect(m.as(b).run()).toBe(m.map(() => b).run())
        expect(m.asUnit().run()).toBe(m.map(() => undefined).run())
      })
    )
  })

  it('fromExcept is the inverse of attempt', async () => {
    await fc.assert(
      fc.property(arbExcept, (x) => {
        const [tag, value] = parts(IO.fromExcept(x).attempt().run())
        const [xTag, xValue] = parts(x)
        expect(tag).toBe(xTag)
        expect(value).toBe(xValue)
      })
    )
  })

  it('failed gives a failed Except holding the error through attempt', async () => {
    await fc.assert(
      fc.property(fc.string(), (s) => {
        const error = new Error(s)
        expect(parts(IO.failed<number>(error).attempt().run())).toStrictEqual([
          'failed',
          error,
        ])
        expect(parts(IO.failed<number>(error).attempt().run())[1]).toBe(error)
      })
    )
  })
})
