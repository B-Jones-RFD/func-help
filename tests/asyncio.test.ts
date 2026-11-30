import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { AsyncIO, Except, IO } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

const settle = (io: AsyncIO<number>) =>
  io.run().then(
    (v) => ['ok', v] as const,
    (e: unknown) => ['err', String(e)] as const
  )

const arbAsyncIO: fc.Arbitrary<AsyncIO<number>> = fc.oneof(
  fc.integer().map((n) => AsyncIO.of(n)),
  fc.integer().map((n) => AsyncIO.from(async () => n)),
  fc.string().map((s) => AsyncIO.from<number>(() => Promise.reject(s)))
)

describe('AsyncIO laws', () => {
  itObeysMonadLaws({
    of: AsyncIO.of,
    arb: arbAsyncIO,
    equals: async (x, y) =>
      JSON.stringify(await settle(x)) === JSON.stringify(await settle(y)),
  })
  itObeysDoLaws({
    of: AsyncIO.of,
    arb: arbAsyncIO,
    equals: async (x, y) =>
      JSON.stringify(await settle(x)) === JSON.stringify(await settle(y)),
    do: (block) => AsyncIO.do(block),
  })
})

describe('AsyncIO laziness', () => {
  it('does not call the effect or any function when an AsyncIO is built', () => {
    const effect = vi.fn(() => Promise.resolve(1))
    const mapper = vi.fn((n: number) => n + 1)
    const binder = vi.fn((n: number) => AsyncIO.of(n * 2))
    const sideEffect = vi.fn()

    AsyncIO.from(effect).map(mapper).bind(binder).bind(binder).tap(sideEffect)

    expect(effect).not.toHaveBeenCalled()
    expect(mapper).not.toHaveBeenCalled()
    expect(binder).not.toHaveBeenCalled()
    expect(sideEffect).not.toHaveBeenCalled()
  })

  it('calls the effect once for each run', async () => {
    const effect = vi.fn(() => Promise.resolve(1))
    const io = AsyncIO.from(effect).map((n) => n + 1)

    await expect(io.run()).resolves.toBe(2)
    expect(effect).toHaveBeenCalledTimes(1)
    await expect(io.run()).resolves.toBe(2)
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('runs the inner AsyncIO of bind once for each run', async () => {
    const inner = vi.fn(() => Promise.resolve(10))
    const io = AsyncIO.of(1).bind((n) => AsyncIO.from(inner).map((m) => m + n))

    expect(inner).not.toHaveBeenCalled()
    await expect(io.run()).resolves.toBe(11)
    await expect(io.run()).resolves.toBe(11)
    expect(inner).toHaveBeenCalledTimes(2)
  })
})

describe('AsyncIO.of', () => {
  it('resolves to the lifted value', async () => {
    await expect(AsyncIO.of('a').run()).resolves.toBe('a')
  })
})

describe('AsyncIO.from', () => {
  it('resolves to the value the effect resolves to', async () => {
    await expect(AsyncIO.from(async () => 7).run()).resolves.toBe(7)
  })

  it('rejects with the error the effect rejects with', async () => {
    const error = new Error('from failed')
    const io = AsyncIO.from<number>(() => Promise.reject(error))

    await expect(io.run()).rejects.toBe(error)
  })
})

describe('AsyncIO.fromIO', () => {
  it("resolves to the IO's value", async () => {
    await expect(AsyncIO.fromIO(IO.of(7)).run()).resolves.toBe(7)
  })

  it('runs the IO on each run, not when built', async () => {
    const effect = vi.fn(() => 1)
    const io = AsyncIO.fromIO(IO.from(effect))
    expect(effect).not.toHaveBeenCalled()
    await io.run()
    await io.run()
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('rejects with what the IO throws, without throwing from run', async () => {
    const error = new Error('io failed')
    const io = AsyncIO.fromIO(
      IO.from<number>(() => {
        throw error
      })
    )
    let pending: Promise<number> | undefined
    expect(() => {
      pending = io.run()
    }).not.toThrow()
    await expect(pending).rejects.toBe(error)
  })
})

describe('AsyncIO.fromExcept', () => {
  it('resolves to the ok value', async () => {
    await expect(AsyncIO.fromExcept(Except.ok(4)).run()).resolves.toBe(4)
  })

  it("rejects with the failure's Error itself", async () => {
    const error = new Error('bad')
    await expect(
      AsyncIO.fromExcept(Except.failed<number>(error)).run()
    ).rejects.toBe(error)
  })
})

describe('AsyncIO.attempt', () => {
  type View = readonly ['failed', unknown] | readonly ['ok', number]
  const view = (e: Except<number>) =>
    e.fold<View>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )
  const error = new Error('boom')

  it('gives ok holding the value when it resolves', async () => {
    expect(view(await AsyncIO.of(3).attempt().run())).toStrictEqual(['ok', 3])
  })

  it('captures a rejection with an Error', async () => {
    const io = AsyncIO.from<number>(() => Promise.reject(error)).attempt()
    expect(view(await io.run())).toStrictEqual(['failed', error])
  })

  it('captures a synchronous throw from the effect', async () => {
    const io = AsyncIO.from<number>(() => {
      throw error
    }).attempt()
    expect(view(await io.run())).toStrictEqual(['failed', error])
  })

  it('captures a throw from a map function before it', async () => {
    const io = AsyncIO.of(1)
      .map((): number => {
        throw error
      })
      .attempt()
    expect(view(await io.run())).toStrictEqual(['failed', error])
  })

  it('wraps a non-Error rejection with the original as cause', async () => {
    const result = await AsyncIO.from<number>(() => Promise.reject('boom'))
      .attempt()
      .run()
    const caught = result.fold(
      (e) => e,
      () => undefined
    )
    expect(caught).toBeInstanceOf(Error)
    expect(caught?.cause).toBe('boom')
  })

  it('captures a rejection with a value that cannot be turned into a string', async () => {
    const thrown: unknown = Object.create(null)
    const result = await AsyncIO.from<number>(() => Promise.reject(thrown))
      .attempt()
      .run()
    expect(
      result.fold(
        (e) => e.cause,
        () => undefined
      )
    ).toBe(thrown)
  })

  it('never rejects', async () => {
    const io = AsyncIO.from<number>(() => Promise.reject(error)).attempt()
    await expect(io.run()).resolves.toBeDefined()
  })

  it('runs nothing until run, and runs the effect again on each run', async () => {
    const effect = vi.fn(async () => 1)
    const io = AsyncIO.from(effect).attempt()
    expect(effect).not.toHaveBeenCalled()
    await io.run()
    await io.run()
    expect(effect).toHaveBeenCalledTimes(2)
  })
})

describe('AsyncIO.map', () => {
  it('resolves to the mapped value', async () => {
    const mapper = vi.fn((n: number) => `${n}!`)
    const io = AsyncIO.of(3).map(mapper)

    await expect(io.run()).resolves.toBe('3!')
    expect(mapper).toHaveBeenCalledTimes(1)
    expect(mapper).toHaveBeenCalledWith(3)
  })

  it('does not call the mapper and rejects with the source error when the source rejects', async () => {
    const error = new Error('source failed')
    const mapper = vi.fn((n: number) => n + 1)
    const source = AsyncIO.from<number>(() => Promise.reject(error))
    const io = source.map(mapper)

    await expect(io.run()).rejects.toBe(error)
    expect(mapper).not.toHaveBeenCalled()
  })

  it('rejects with the mapper error when the mapper throws', async () => {
    const error = new Error('mapper failed')
    const io = AsyncIO.of(1).map((): number => {
      throw error
    })

    await expect(io.run()).rejects.toBe(error)
  })
})

describe('AsyncIO.bind', () => {
  it('resolves to the value of the returned AsyncIO', async () => {
    const binder = vi.fn((n: number) => AsyncIO.from(async () => n * 2))
    const io = AsyncIO.of(4).bind(binder)

    await expect(io.run()).resolves.toBe(8)
    expect(binder).toHaveBeenCalledTimes(1)
    expect(binder).toHaveBeenCalledWith(4)
  })

  it('rejects with the error of the returned AsyncIO when it rejects', async () => {
    const error = new Error('inner failed')
    const io = AsyncIO.of(1).bind(() =>
      AsyncIO.from<number>(() => Promise.reject(error))
    )

    await expect(io.run()).rejects.toBe(error)
  })

  it('does not call the function and rejects with the source error when the source rejects', async () => {
    const error = new Error('source failed')
    const binder = vi.fn((n: number) => AsyncIO.of(n))
    const source = AsyncIO.from<number>(() => Promise.reject(error))
    const io = source.bind(binder)

    await expect(io.run()).rejects.toBe(error)
    expect(binder).not.toHaveBeenCalled()
  })

  it('rejects with the function error when the function throws', async () => {
    const error = new Error('binder failed')
    const io = AsyncIO.of(1).bind((): AsyncIO<number> => {
      throw error
    })

    await expect(io.run()).rejects.toBe(error)
  })
})

describe('AsyncIO.tap', () => {
  it('runs the side effect with the value and resolves to the original value', async () => {
    const sideEffect = vi.fn()
    const io = AsyncIO.of(42).tap(sideEffect)

    await expect(io.run()).resolves.toBe(42)
    expect(sideEffect).toHaveBeenCalledTimes(1)
    expect(sideEffect).toHaveBeenCalledWith(42)
  })

  it('rejects with the effect error and does not run the side effect when the effect rejects', async () => {
    const error = new Error('effect failed')
    const sideEffect = vi.fn()
    const io = AsyncIO.from<number>(() => Promise.reject(error)).tap(sideEffect)

    await expect(io.run()).rejects.toBe(error)
    expect(sideEffect).not.toHaveBeenCalled()
  })

  it('rejects with the side effect error when the side effect throws', async () => {
    const error = new Error('side effect failed')
    const io = AsyncIO.of(1).tap(() => {
      throw error
    })

    await expect(io.run()).rejects.toBe(error)
  })
})

describe('AsyncIO.run', () => {
  it('returns a rejected promise instead of throwing when the effect throws synchronously', async () => {
    const io = AsyncIO.from<number>(() => {
      throw new Error('x')
    })

    expect(() => {
      io.run().catch(() => undefined)
    }).not.toThrow()
    await expect(io.run()).rejects.toThrow('x')
  })

  it('rejects the promise of a mapped AsyncIO when the source effect throws synchronously', async () => {
    const io = AsyncIO.from<number>(() => {
      throw new Error('x')
    }).map((n) => n + 1)

    await expect(io.run()).rejects.toThrow('x')
  })
})

describe('AsyncIO.do', () => {
  it('runs nothing until run', async () => {
    const beforeFirstYield = vi.fn()
    const effect = vi.fn(() => Promise.resolve(1))
    const prog = AsyncIO.do(function* () {
      beforeFirstYield()
      return yield* AsyncIO.from(effect)
    })
    expect(beforeFirstYield).not.toHaveBeenCalled()
    expect(effect).not.toHaveBeenCalled()
    await expect(prog.run()).resolves.toBe(1)
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('gives the same result and repeats the effects on every run', async () => {
    const effect = vi.fn(() => Promise.resolve(2))
    const prog = AsyncIO.do(function* () {
      const a = yield* AsyncIO.of(1)
      const b = yield* AsyncIO.from(effect)
      return a + b
    })
    await expect(prog.run()).resolves.toBe(3)
    await expect(prog.run()).resolves.toBe(3)
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('waits for each step in order', async () => {
    const order: string[] = []
    const step = (name: string, ms: number) =>
      AsyncIO.from(
        () =>
          new Promise<string>((resolve) =>
            setTimeout(() => {
              order.push(name)
              resolve(name)
            }, ms)
          )
      )
    const prog = AsyncIO.do(function* () {
      const a = yield* step('slow', 20)
      const b = yield* step('fast', 0)
      return `${a},${b}`
    })
    await expect(prog.run()).resolves.toBe('slow,fast')
    expect(order).toStrictEqual(['slow', 'fast'])
  })

  it('rejects run with a block error; run never throws', async () => {
    const boom = new Error('boom')
    const prog = AsyncIO.do(function* () {
      yield* AsyncIO.of(1)
      throw boom
    })
    await expect(prog.run()).rejects.toBe(boom)
  })
})

describe('AsyncIO.do with fromIO and fromExcept', () => {
  it('binds the values of a lifted IO and a lifted Except', async () => {
    const prog = AsyncIO.do(function* () {
      const a = yield* AsyncIO.fromIO(IO.of(1))
      const b = yield* AsyncIO.fromExcept(Except.ok(2))
      return a + b
    })
    await expect(prog.run()).resolves.toBe(3)
  })

  it('rejects with the Error of a lifted failure', async () => {
    const error = new Error('bad')
    const prog = AsyncIO.do(function* () {
      const a = yield* AsyncIO.fromExcept(Except.failed<number>(error))
      return a + 1
    })
    await expect(prog.run()).rejects.toBe(error)
  })
})

const delay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

describe('AsyncIO.traverse', () => {
  it('resolves to [] for an empty array', async () => {
    await expect(
      AsyncIO.traverse([], (n: number) => AsyncIO.of(n)).run()
    ).resolves.toStrictEqual([])
  })

  it('runs one item after another, keeping results in input order', async () => {
    const log: string[] = []
    const task = (ms: number, i: number) =>
      AsyncIO.from(async () => {
        log.push(`start ${i}`)
        await delay(ms)
        log.push(`end ${i}`)
        return ms
      })
    await expect(
      AsyncIO.traverse([30, 10, 20], task).run()
    ).resolves.toStrictEqual([30, 10, 20])
    expect(log).toStrictEqual([
      'start 0',
      'end 0',
      'start 1',
      'end 1',
      'start 2',
      'end 2',
    ])
  })

  it('stops at the first rejection; later items do not start', async () => {
    const error = new Error('item 1 failed')
    const later = vi.fn(() => Promise.resolve(2))
    const io = AsyncIO.traverse([0, 1, 2], (n) =>
      n === 1
        ? AsyncIO.from<number>(() => Promise.reject(error))
        : AsyncIO.from(n === 2 ? later : () => Promise.resolve(n))
    )
    await expect(io.run()).rejects.toBe(error)
    expect(later).not.toHaveBeenCalled()
  })

  it('rejects with a throw from f and does not call f again', async () => {
    const error = new Error('f threw')
    const f = vi.fn((n: number): AsyncIO<number> => {
      if (n === 1) throw error
      return AsyncIO.of(n)
    })
    await expect(AsyncIO.traverse([0, 1, 2], f).run()).rejects.toBe(error)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('calls neither f nor any effect until run, and repeats on each run', async () => {
    const effect = vi.fn((n: number) => Promise.resolve(n))
    const f = vi.fn((n: number) => AsyncIO.from(() => effect(n)))
    const io = AsyncIO.traverse([1, 2], f)
    expect(f).not.toHaveBeenCalled()
    expect(effect).not.toHaveBeenCalled()
    await io.run()
    await io.run()
    expect(f).toHaveBeenCalledTimes(4)
    expect(effect).toHaveBeenCalledTimes(4)
  })

  it('copies the array when built', async () => {
    const items = [1, 2]
    const io = AsyncIO.traverse(items, (n) => AsyncIO.of(n))
    items.push(3)
    await expect(io.run()).resolves.toStrictEqual([1, 2])
  })
})

describe('AsyncIO.sequence', () => {
  it('resolves to [] for an empty array', async () => {
    const items: AsyncIO<number>[] = []
    await expect(AsyncIO.sequence(items).run()).resolves.toStrictEqual([])
  })

  it('runs one after another, keeping results in input order', async () => {
    const log: string[] = []
    const task = (ms: number, i: number) =>
      AsyncIO.from(async () => {
        log.push(`start ${i}`)
        await delay(ms)
        log.push(`end ${i}`)
        return ms
      })
    const items: AsyncIO<number>[] = [task(30, 0), task(10, 1)]
    await expect(AsyncIO.sequence(items).run()).resolves.toStrictEqual([30, 10])
    expect(log).toStrictEqual(['start 0', 'end 0', 'start 1', 'end 1'])
  })

  it('stops at the first rejection', async () => {
    const error = new Error('bad')
    const later = vi.fn(() => Promise.resolve(2))
    const items: AsyncIO<number>[] = [
      AsyncIO.from(() => Promise.reject(error)),
      AsyncIO.from(later),
    ]
    await expect(AsyncIO.sequence(items).run()).rejects.toBe(error)
    expect(later).not.toHaveBeenCalled()
  })

  it('collects a tuple of mixed values into a tuple', async () => {
    await expect(
      AsyncIO.sequence([AsyncIO.of('localhost'), AsyncIO.of(8080)]).run()
    ).resolves.toStrictEqual(['localhost', 8080])
  })
})

describe('AsyncIO.mapConcurrently', () => {
  it('resolves to [] for an empty array', async () => {
    await expect(
      AsyncIO.mapConcurrently([], (n: number) => AsyncIO.of(n)).run()
    ).resolves.toStrictEqual([])
  })

  it('keeps input order when tasks finish out of order', async () => {
    const io = AsyncIO.mapConcurrently([30, 10, 20], (ms, i) =>
      AsyncIO.from(async () => {
        await delay(ms)
        return i
      })
    )
    await expect(io.run()).resolves.toStrictEqual([0, 1, 2])
  })

  it('starts every item before any resolves', async () => {
    const log: string[] = []
    const io = AsyncIO.mapConcurrently([20, 10], (ms, i) =>
      AsyncIO.from(async () => {
        log.push(`start ${i}`)
        await delay(ms)
        log.push(`end ${i}`)
        return i
      })
    )
    await io.run()
    expect(log).toStrictEqual(['start 0', 'start 1', 'end 1', 'end 0'])
  })

  it('starts every item before any resolves, when they resolve at once', async () => {
    const log: string[] = []
    const io = AsyncIO.mapConcurrently([0, 1, 2], (n) =>
      AsyncIO.from(() => {
        log.push(`start ${n}`)
        return Promise.resolve(n).then((v) => {
          log.push(`end ${n}`)
          return v
        })
      })
    )
    await expect(io.run()).resolves.toStrictEqual([0, 1, 2])
    expect(log.slice(0, 3)).toStrictEqual(['start 0', 'start 1', 'start 2'])
  })

  it('rejects with the first rejection in time', async () => {
    const slow = new Error('item 0, 30 ms')
    const fast = new Error('item 1, 10 ms')
    const io = AsyncIO.mapConcurrently([0, 1], (n) =>
      AsyncIO.from<number>(async () => {
        await delay(n === 0 ? 30 : 10)
        throw n === 0 ? slow : fast
      })
    )
    await expect(io.run()).rejects.toBe(fast)
    await delay(40)
  })

  it("treats a throw from f as that item's rejection and still starts the rest", async () => {
    const thrown = new Error('f threw for item 1')
    const later = new Error('item 0 rejects later')
    const third = vi.fn(() => Promise.resolve(2))
    const f = vi.fn((n: number): AsyncIO<number> => {
      if (n === 1) throw thrown
      if (n === 2) return AsyncIO.from(third)
      return AsyncIO.from(async () => {
        await delay(20)
        throw later
      })
    })
    await expect(AsyncIO.mapConcurrently([0, 1, 2], f).run()).rejects.toBe(
      thrown
    )
    expect(f).toHaveBeenCalledTimes(3)
    expect(third).toHaveBeenCalledTimes(1)
    await delay(30)
  })

  it('calls neither f nor any effect until run, and repeats on each run', async () => {
    const effect = vi.fn((n: number) => Promise.resolve(n))
    const f = vi.fn((n: number) => AsyncIO.from(() => effect(n)))
    const io = AsyncIO.mapConcurrently([1, 2], f)
    expect(f).not.toHaveBeenCalled()
    expect(effect).not.toHaveBeenCalled()
    await io.run()
    await io.run()
    expect(f).toHaveBeenCalledTimes(4)
    expect(effect).toHaveBeenCalledTimes(4)
  })
})

describe('AsyncIO.concurrently', () => {
  it('resolves to [] for an empty array', async () => {
    const items: AsyncIO<number>[] = []
    await expect(AsyncIO.concurrently(items).run()).resolves.toStrictEqual([])
  })

  it('starts every item at once and keeps input order', async () => {
    const log: string[] = []
    const task = (ms: number, i: number) =>
      AsyncIO.from(async () => {
        log.push(`start ${i}`)
        await delay(ms)
        log.push(`end ${i}`)
        return ms
      })
    const items: AsyncIO<number>[] = [task(20, 0), task(10, 1)]
    await expect(AsyncIO.concurrently(items).run()).resolves.toStrictEqual([
      20, 10,
    ])
    expect(log).toStrictEqual(['start 0', 'start 1', 'end 1', 'end 0'])
  })

  it('collects a tuple of mixed values into a tuple', async () => {
    await expect(
      AsyncIO.concurrently([AsyncIO.of('localhost'), AsyncIO.of(8080)]).run()
    ).resolves.toStrictEqual(['localhost', 8080])
  })
})

describe('AsyncIO many-values laws', () => {
  const settleList = (io: AsyncIO<number[]>) =>
    io.run().then(
      (v) => ['ok', v] as const,
      (e: unknown) => ['err', String(e)] as const
    )
  const arbF = fc.func<[number, number], AsyncIO<number>>(arbAsyncIO)

  it('traverse(xs, f) is sequence(xs.map(f))', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer()), arbF, async (xs, f) => {
        expect(await settleList(AsyncIO.traverse(xs, f))).toStrictEqual(
          await settleList(AsyncIO.sequence(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })

  it('mapConcurrently(xs, f) is concurrently(xs.map(f))', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer()), arbF, async (xs, f) => {
        expect(await settleList(AsyncIO.mapConcurrently(xs, f))).toStrictEqual(
          await settleList(AsyncIO.concurrently(xs.map((x, i) => f(x, i))))
        )
      })
    )
  })
})

describe('AsyncIO.do with concurrently', () => {
  it('binds the tuple of results', async () => {
    const prog = AsyncIO.do(function* () {
      const [n, s] = yield* AsyncIO.concurrently([
        AsyncIO.of(1),
        AsyncIO.of('a'),
      ])
      return `${s}${n}`
    })
    await expect(prog.run()).resolves.toBe('a1')
  })
})
