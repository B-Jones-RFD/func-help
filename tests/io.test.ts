import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import fc from 'fast-check'
import { type Unit, type Except, IO } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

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

  it('should not call the promise thunk when built with fromPromise', () => {
    const thunk = vi.fn(() => Promise.resolve(1))
    IO.fromPromise(thunk)
    expect(thunk).not.toHaveBeenCalled()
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

describe('IO.fromPromise', () => {
  it('should return the promise the thunk returns from run', async () => {
    const promise = Promise.resolve(7)
    const thunk = vi.fn(() => promise)
    const io = IO.fromPromise(thunk)
    const result = io.run()
    expect(result).toBe(promise)
    expect(thunk).toHaveBeenCalledTimes(1)
    await expect(result).resolves.toBe(7)
  })

  it('should return a rejecting promise from run when the thunk rejects', async () => {
    const error = new Error('boom')
    const io = IO.fromPromise(() => Promise.reject(error))
    await expect(io.run()).rejects.toBe(error)
  })

  it('should throw from run, not from fromPromise, when the thunk throws', () => {
    const error = new Error('boom')
    const thunk = (): Promise<number> => {
      throw error
    }
    const io = IO.fromPromise(thunk)
    expect(() => io.run()).toThrow(error)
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

  it('traverse(xs, f) is sequence(xs.map(f))', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), arbF, (xs, f) => {
        expect(runView(IO.traverse(xs, f))).toStrictEqual(
          runView(IO.sequence(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })
})
