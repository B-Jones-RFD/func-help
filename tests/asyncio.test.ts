import { describe, it, expect, vi } from 'vitest'
import * as fc from 'fast-check'
import { AsyncIO, Except, IO } from '../src/index.js'
import { DEPTH, delay, itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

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

describe('AsyncIO.failed', () => {
  it("rejects with the error itself, and run doesn't throw", async () => {
    const error = new Error('boom')
    const io = AsyncIO.failed<number>(error)
    let p: Promise<number> | undefined
    expect(() => {
      p = io.run()
    }).not.toThrow()
    await expect(p).rejects.toBe(error)
  })

  it('rejects again on every run', async () => {
    const error = new Error('boom')
    const io = AsyncIO.failed<number>(error)
    await expect(io.run()).rejects.toBe(error)
    await expect(io.run()).rejects.toBe(error)
  })

  it('resolves to a failed Except holding the error through attempt', async () => {
    const error = new Error('boom')
    const result = await AsyncIO.failed<number>(error).attempt().run()
    expect(
      result.fold<unknown>(
        (e) => e,
        () => 'ok'
      )
    ).toBe(error)
  })

  it("doesn't call a map chained after it", async () => {
    const f = vi.fn((n: number) => n + 1)
    await expect(
      AsyncIO.failed<number>(new Error('boom')).map(f).run()
    ).rejects.toBeInstanceOf(Error)
    expect(f).not.toHaveBeenCalled()
  })

  it('settles at the same point as fromExcept of a failed Except', async () => {
    const order = async (io: AsyncIO<number>) => {
      const log: string[] = []
      const ticks = Promise.resolve()
        .then(() => log.push('tick 1'))
        .then(() => log.push('tick 2'))
        .then(() => log.push('tick 3'))
        .then(() => log.push('tick 4'))
      const settled = io.run().catch(() => log.push('settled'))
      await Promise.all([ticks, settled])
      return log
    }
    const error = new Error('boom')
    const viaFailed = await order(AsyncIO.failed(error))
    const viaFromExcept = await order(
      AsyncIO.fromExcept(Except.failed<number>(error))
    )
    expect(viaFailed).toStrictEqual(viaFromExcept)
    expect(viaFailed).toContain('settled')
  })
})

describe('AsyncIO.do with failed', () => {
  it('rejects run with the error and skips later steps', async () => {
    const error = new Error('stop')
    const later = vi.fn(() => Promise.resolve(1))
    const program = (stop: boolean) =>
      AsyncIO.do(function* () {
        const a = yield* AsyncIO.of(1)
        if (stop) yield* AsyncIO.failed(error)
        const b = yield* AsyncIO.from(later)
        return a + b
      })
    await expect(program(true).run()).rejects.toBe(error)
    expect(later).not.toHaveBeenCalled()
    await expect(program(false).run()).resolves.toBe(2)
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

describe('AsyncIO.join', () => {
  it('resolves to the inner value, running the outer effect first', async () => {
    const log: string[] = []
    const nested = AsyncIO.from(async () => {
      log.push('outer')
      return AsyncIO.from(async () => {
        log.push('inner')
        return 3
      })
    })
    await expect(AsyncIO.join(nested).run()).resolves.toBe(3)
    expect(log).toStrictEqual(['outer', 'inner'])
  })

  it('rejects with an outer rejection', async () => {
    const error = new Error('outer')
    const joined = AsyncIO.join(AsyncIO.failed<AsyncIO<number>>(error))
    await expect(joined.run()).rejects.toBe(error)
  })

  it('rejects with an inner rejection', async () => {
    const error = new Error('inner')
    const joined = AsyncIO.join(AsyncIO.of(AsyncIO.failed<number>(error)))
    await expect(joined.run()).rejects.toBe(error)
  })

  it('runs nothing when built', () => {
    const effect = vi.fn(() => Promise.resolve(AsyncIO.of(1)))
    AsyncIO.join(AsyncIO.from(effect))
    expect(effect).not.toHaveBeenCalled()
  })
})

describe('AsyncIO.as and AsyncIO.asUnit', () => {
  it('runs the effect once per run and resolves to the new value', async () => {
    const effect = vi.fn(() => Promise.resolve(3))
    const io = AsyncIO.from(effect)
    await expect(io.as('b').run()).resolves.toBe('b')
    await expect(io.asUnit().run()).resolves.toBeUndefined()
    expect(effect).toHaveBeenCalledTimes(2)
  })

  it('rejects with a rejection from the effect itself', async () => {
    const error = new Error('boom')
    await expect(AsyncIO.failed<number>(error).as('b').run()).rejects.toBe(
      error
    )
    await expect(AsyncIO.failed<number>(error).asUnit().run()).rejects.toBe(
      error
    )
  })

  it('binds the replaced value in AsyncIO.do, after the effect runs', async () => {
    const effect = vi.fn(() => Promise.resolve(3))
    const prog = AsyncIO.do(function* () {
      const x = yield* AsyncIO.from(effect).as('b')
      return x
    })
    await expect(prog.run()).resolves.toBe('b')
    expect(effect).toHaveBeenCalledTimes(1)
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

describe('AsyncIO.tap with an async function', () => {
  it('resolves without waiting for the promise the function returns', async () => {
    let finish = () => {}
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    // If tap waited for the promise, this would never resolve.
    const io = AsyncIO.of(1).tap(() => pending)
    await expect(io.run()).resolves.toBe(1)
    finish()
    await pending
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

describe('AsyncIO.do with a step that rejects', () => {
  it('does not run a catch or finally around a step that rejects', async () => {
    const error = new Error('boom')
    const caught = vi.fn()
    const cleanup = vi.fn()
    const program = AsyncIO.do(function* () {
      try {
        return yield* AsyncIO.failed<number>(error)
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    await expect(program.run()).rejects.toBe(error)
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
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

  it('copies the array when built', async () => {
    const items = [1, 2]
    const io = AsyncIO.mapConcurrently(items, (n) => AsyncIO.of(n))
    items.push(3)
    await expect(io.run()).resolves.toStrictEqual([1, 2])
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

  it('copies the array when built', async () => {
    const items = [AsyncIO.of(1), AsyncIO.of(2)]
    const io = AsyncIO.concurrently(items)
    items.push(AsyncIO.of(3))
    await expect(io.run()).resolves.toStrictEqual([1, 2])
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

// Start and callback timing, promise adoption, attempt, and the patterns that
// already ran at any depth: behaviour the stack-safe run loop must keep.

describe('AsyncIO start timing', () => {
  it('calls the first effect before run returns', async () => {
    const effect = vi.fn(() => Promise.resolve(1))
    const mapped = AsyncIO.from(effect)
      .map((n) => n + 1)
      .run()
    expect(effect).toHaveBeenCalledTimes(1)
    await expect(mapped).resolves.toBe(2)

    const bare = vi.fn(() => Promise.resolve(1))
    const p = AsyncIO.from(bare).run()
    expect(bare).toHaveBeenCalledTimes(1)
    await expect(p).resolves.toBe(1)
  })

  it('starts every mapConcurrently item, in order, before run returns', async () => {
    const seen: number[] = []
    const p = AsyncIO.mapConcurrently([0, 1, 2], (n) =>
      AsyncIO.from(() => {
        seen.push(n)
        return Promise.resolve(n)
      })
    ).run()
    expect(seen).toStrictEqual([0, 1, 2])
    await expect(p).resolves.toStrictEqual([0, 1, 2])
  })

  it('starts the innermost of 255 nested mapConcurrently levels before run returns', async () => {
    let started = false
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.from(() => {
            started = true
            return Promise.resolve(0)
          })
        : AsyncIO.mapConcurrently([k], () => page(k - 1)).map(([x]) => x + 1)
    const p = page(255).run()
    expect(started).toBe(true)
    await expect(p).resolves.toBe(255)
  })

  it('calls f and starts the first traverse item before run returns', async () => {
    const started: number[] = []
    const f = vi.fn((n: number) =>
      AsyncIO.from(() => {
        started.push(n)
        return Promise.resolve(n)
      })
    )
    const p = AsyncIO.traverse([0, 1], f).run()
    expect(f).toHaveBeenCalledTimes(1)
    expect(started).toStrictEqual([0])
    await expect(p).resolves.toStrictEqual([0, 1])
  })

  it('starts the first sequence item before run returns', async () => {
    const started: number[] = []
    const item = (n: number) =>
      AsyncIO.from(() => {
        started.push(n)
        return Promise.resolve(n)
      })
    const p = AsyncIO.sequence([item(0), item(1)]).run()
    expect(started).toStrictEqual([0])
    await expect(p).resolves.toStrictEqual([0, 1])
  })
})

describe('AsyncIO callback timing', () => {
  it('runs no map callback over of before run returns', async () => {
    let ran = false
    const p = AsyncIO.of(1)
      .map(() => {
        ran = true
      })
      .run()
    expect(ran).toBe(false)
    await p
    expect(ran).toBe(true)
  })

  it('interleaves two concurrent map chains step by step', async () => {
    const log: string[] = []
    const chain = (n: string) =>
      AsyncIO.of(0)
        .map(() => log.push(`${n}1`))
        .map(() => log.push(`${n}2`))
        .map(() => log.push(`${n}3`))
    await AsyncIO.concurrently([chain('a'), chain('b')]).run()
    expect(log).toStrictEqual(['a1', 'b1', 'a2', 'b2', 'a3', 'b3'])
  })

  it('interleaves two concurrent chains over resolved promises', async () => {
    const log: string[] = []
    const chain = (n: string) =>
      AsyncIO.from(() => Promise.resolve(0))
        .map(() => log.push(`${n}1`))
        .bind(() => AsyncIO.from(() => Promise.resolve(0)))
        .map(() => log.push(`${n}2`))
    await AsyncIO.concurrently([chain('a'), chain('b')]).run()
    expect(log).toStrictEqual(['a1', 'b1', 'a2', 'b2'])
  })

  it('interleaves a chain with a separate promise chain', async () => {
    const log: string[] = []
    const p = AsyncIO.of(0)
      .map(() => log.push('m1'))
      .map(() => log.push('m2'))
      .run()
    void Promise.resolve()
      .then(() => log.push('p1'))
      .then(() => log.push('p2'))
    await p
    await new Promise<void>((resolve) => {
      setTimeout(resolve)
    })
    expect(log).toStrictEqual(['m1', 'p1', 'm2', 'p2'])
  })
})

describe('AsyncIO promise adoption', () => {
  it('adopts a promise passed to of', async () => {
    await expect(AsyncIO.of(Promise.resolve(3)).run()).resolves.toBe(3)
  })

  it('adopts a promise a map function returns', async () => {
    const io = AsyncIO.of(1).map(() => Promise.resolve(2))
    await expect(io.run()).resolves.toBe(2)
  })

  // The next function's argument shows it: run() alone can't resolve to a
  // promise, whether or not the value was awaited first.
  it('gives the next function what a promise from a lifted IO resolves to', async () => {
    const next = vi.fn()
    await AsyncIO.fromIO(IO.of(Promise.resolve(3)))
      .tap(next)
      .run()
    expect(next.mock.calls).toStrictEqual([[3]])
  })

  it('gives the next function what a promise in a lifted Except resolves to', async () => {
    const next = vi.fn()
    await AsyncIO.fromExcept(Except.ok(Promise.resolve(3)))
      .tap(next)
      .run()
    expect(next.mock.calls).toStrictEqual([[3]])
  })
})

describe('AsyncIO.attempt semantics', () => {
  const error = new Error('boom')
  type View = readonly ['failed', unknown] | readonly ['ok', unknown]
  const view = (e: Except<unknown>): View =>
    e.fold<View>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )

  it('lets the innermost of nested attempts catch', async () => {
    const io = AsyncIO.of(1)
      .map((): number => {
        throw error
      })
      .attempt()
      .attempt()
    const outer = view(await io.run())
    expect(outer[0]).toBe('ok')
    expect(view(outer[1] as Except<unknown>)).toStrictEqual(['failed', error])
  })

  it('rejects run when a function chained after attempt throws', async () => {
    const io = AsyncIO.of(1)
      .attempt()
      .map((): number => {
        throw error
      })
    await expect(io.run()).rejects.toBe(error)
  })

  it('carries on with the steps after an attempt once it captures a rejection', async () => {
    const after = vi.fn((s: string) => AsyncIO.of(`${s}!`))
    const io = AsyncIO.from<number>(() => Promise.reject(error))
      .attempt()
      .map((e) =>
        e.fold(
          () => 'recovered',
          () => 'ok'
        )
      )
      .bind(after)
    await expect(io.run()).resolves.toBe('recovered!')
    expect(after).toHaveBeenCalledTimes(1)
  })
})

describe('AsyncIO safe patterns at depth', () => {
  const error = new Error('bottom')
  type View = readonly ['failed', unknown] | readonly ['ok', unknown]
  const view = (e: Except<unknown>): View =>
    e.fold<View>(
      (err) => ['failed', err],
      (a) => ['ok', a]
    )
  const range = Array.from({ length: DEPTH }, (_, i) => i)

  it('runs a recursive bind loop DEPTH deep', async () => {
    const down = (n: number): AsyncIO<number> =>
      n === 0 ? AsyncIO.of(0) : AsyncIO.of(n - 1).bind(down)
    await expect(down(DEPTH).run()).resolves.toBe(0)

    const up = (n: number): AsyncIO<number> =>
      n === 0
        ? AsyncIO.of(0)
        : AsyncIO.of(n - 1)
            .bind(up)
            .map((x) => x + 1)
    await expect(up(DEPTH).run()).resolves.toBe(DEPTH)
  })

  it('runs a recursive loop with attempt at every step DEPTH deep, and a rejection at the bottom comes back failed under DEPTH ok layers', async () => {
    const loop = (n: number): AsyncIO<Except<unknown>> => {
      const io: AsyncIO<unknown> =
        n === 0
          ? AsyncIO.from(() => Promise.reject(error))
          : AsyncIO.of(n).bind(() => loop(n - 1))
      return io.attempt()
    }
    let layer = view(await loop(DEPTH).run())
    let okLayers = 0
    while (layer[0] === 'ok') {
      okLayers++
      layer = view(layer[1] as Except<unknown>)
    }
    expect(okLayers).toBe(DEPTH)
    expect(layer[1]).toBe(error)
  })

  it('runs an AsyncIO.do block that yields DEPTH times', async () => {
    const prog = AsyncIO.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++) sum += yield* AsyncIO.of(1)
      return sum
    })
    await expect(prog.run()).resolves.toBe(DEPTH)
  })

  it('runs a recursive AsyncIO.do loop DEPTH deep', async () => {
    const loop = (n: number): AsyncIO<number> =>
      AsyncIO.do(function* () {
        if (n === 0) return 0
        const rest = yield* loop(n - 1)
        return rest + 1
      })
    await expect(loop(DEPTH).run()).resolves.toBe(DEPTH)
  })

  it('traverses DEPTH items in order', async () => {
    const io = AsyncIO.traverse(range, (n) => AsyncIO.of(n))
    await expect(io.run()).resolves.toStrictEqual(range)
  })

  it('maps DEPTH items concurrently in order', async () => {
    const io = AsyncIO.mapConcurrently(range, (n) => AsyncIO.of(n))
    await expect(io.run()).resolves.toStrictEqual(range)
  })

  it('rejects with the same object when the bottom of a recursive loop rejects', async () => {
    const loop = (n: number): AsyncIO<number> =>
      n === 0
        ? AsyncIO.from<number>(() => Promise.reject(error))
        : AsyncIO.of(n - 1).bind(loop)
    await expect(loop(DEPTH).run()).rejects.toBe(error)
  })
})

describe('AsyncIO at depth', () => {
  const error = new Error('source')

  it('runs DEPTH chained maps', async () => {
    let io = AsyncIO.of(0)
    for (let i = 0; i < DEPTH; i++) io = io.map((n) => n + 1)
    await expect(io.run()).resolves.toBe(DEPTH)
  })

  it('runs DEPTH chained binds built in a loop', async () => {
    let io = AsyncIO.of(0)
    for (let i = 0; i < DEPTH; i++) io = io.bind((n) => AsyncIO.of(n + 1))
    await expect(io.run()).resolves.toBe(DEPTH)
  })

  it('runs DEPTH chained taps, calling each once', async () => {
    let calls = 0
    let io = AsyncIO.of(7)
    for (let i = 0; i < DEPTH; i++)
      io = io.tap(() => {
        calls++
      })
    await expect(io.run()).resolves.toBe(7)
    expect(calls).toBe(DEPTH)
  })

  it('runs nothing while a deep chain is built, and every step again on each run', async () => {
    const effect = vi.fn(() => Promise.resolve(0))
    let maps = 0
    let io = AsyncIO.from(effect)
    for (let i = 0; i < DEPTH; i++)
      io = io.map((n) => {
        maps++
        return n + 1
      })
    expect(effect).not.toHaveBeenCalled()
    expect(maps).toBe(0)
    await expect(io.run()).resolves.toBe(DEPTH)
    await expect(io.run()).resolves.toBe(DEPTH)
    expect(effect).toHaveBeenCalledTimes(2)
    expect(maps).toBe(2 * DEPTH)
  })

  it('rejects with the same object when the source of DEPTH chained maps rejects', async () => {
    let io = AsyncIO.from<number>(() => Promise.reject(error))
    for (let i = 0; i < DEPTH; i++) io = io.map((n) => n + 1)
    let p: Promise<number> | undefined
    expect(() => {
      p = io.run()
    }).not.toThrow()
    await expect(p).rejects.toBe(error)
  })
})

describe('AsyncIO.attempt at depth', () => {
  const error = new Error('bottom')

  it('runs a chain of DEPTH map(…).attempt() steps', async () => {
    let io: AsyncIO<number> = AsyncIO.of(0)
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
    await expect(io.run()).resolves.toBe(DEPTH)
  })

  it('captures a rejection from the bottom of DEPTH chained maps', async () => {
    let io = AsyncIO.from<number>(() => Promise.reject(error))
    for (let i = 0; i < DEPTH; i++) io = io.map((n) => n + 1)
    const result = await io.attempt().run()
    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(error)
  })
})

describe('AsyncIO.mapConcurrently at depth', () => {
  it('runs a loop that recurses through mapConcurrently DEPTH deep', async () => {
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.of(0)
        : AsyncIO.mapConcurrently([k], () => page(k - 1)).map(([x]) => x + 1)
    await expect(page(DEPTH).run()).resolves.toBe(DEPTH)
  })

  it('runs DEPTH levels of concurrently nested with nothing between them', async () => {
    // Built in a loop: concurrently takes built values, so building it by
    // recursion would overflow before run.
    let nest: AsyncIO<unknown> = AsyncIO.of(0)
    for (let i = 0; i < DEPTH; i++) nest = AsyncIO.concurrently([nest])
    let value: unknown = await nest.run()
    let levels = 0
    while (Array.isArray(value)) {
      expect(value).toHaveLength(1)
      levels++
      value = value[0]
    }
    expect(levels).toBe(DEPTH)
    expect(value).toBe(0)
  })

  it('starts a run nested 256 levels deep a microtask later', async () => {
    let started = false
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.from(() => {
            started = true
            return Promise.resolve(0)
          })
        : AsyncIO.mapConcurrently([k], () => page(k - 1)).map(([x]) => x + 1)
    const p = page(256).run()
    expect(started).toBe(false)
    await expect(p).resolves.toBe(256)
    expect(started).toBe(true)
  })
})

describe('AsyncIO.traverse and AsyncIO.sequence at depth', () => {
  it('runs a loop that recurses through traverse DEPTH deep', async () => {
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.of(0)
        : AsyncIO.traverse([k], () => page(k - 1)).map(([x]) => x + 1)
    await expect(page(DEPTH).run()).resolves.toBe(DEPTH)
  })

  it('runs DEPTH levels of sequence nested one inside another', async () => {
    // Built in a loop: sequence takes built values, so building it by
    // recursion would overflow before run.
    let io = AsyncIO.of(0)
    for (let i = 0; i < DEPTH; i++)
      io = AsyncIO.sequence([io]).map(([x]) => x + 1)
    await expect(io.run()).resolves.toBe(DEPTH)
  })

  it('starts the innermost item of a loop that recurses through traverse DEPTH deep before run returns', async () => {
    let started = false
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.from(() => {
            started = true
            return Promise.resolve(0)
          })
        : AsyncIO.traverse([k], () => page(k - 1)).map(([x]) => x + 1)
    const p = page(DEPTH).run()
    expect(started).toBe(true)
    await expect(p).resolves.toBe(DEPTH)
  })

  it('starts the innermost item of DEPTH levels of sequence before run returns', async () => {
    let started = false
    let io = AsyncIO.from(() => {
      started = true
      return Promise.resolve(0)
    })
    for (let i = 0; i < DEPTH; i++)
      io = AsyncIO.sequence([io]).map(([x]) => x + 1)
    const p = io.run()
    expect(started).toBe(true)
    await expect(p).resolves.toBe(DEPTH)
  })
})

describe('AsyncIO.bind with a monad of another kind', () => {
  it('rejects run with a TypeError when a bind step returns something other than an AsyncIO', async () => {
    const io = AsyncIO.of(1).bind(() => IO.of(2) as unknown as AsyncIO<number>)
    await expect(io.run()).rejects.toBeInstanceOf(TypeError)
    await expect(io.run()).rejects.toThrow(
      'AsyncIO#bind: f must return an AsyncIO'
    )
  })
})

describe('AsyncIO callback timing after bind, attempt and promises', () => {
  // Runs io beside a separate promise chain of n steps (p1, p2, …), logging
  // each callback, each step, and when run() settles.
  const interleave = async (
    build: (log: string[]) => AsyncIO<unknown>,
    n: number
  ): Promise<string[]> => {
    const log: string[] = []
    const settled = build(log)
      .run()
      .then(
        () => log.push('done'),
        () => log.push('rejected')
      )
    let chain = Promise.resolve()
    for (let i = 1; i <= n; i++)
      chain = chain.then(() => void log.push(`p${i}`))
    await settled
    await chain
    return log
  }

  it('runs a map after a bind three steps into a separate promise chain', async () => {
    const log = await interleave(
      (l) =>
        AsyncIO.of(0)
          .bind(() => AsyncIO.of(1))
          .map(() => l.push('M')),
      5
    )
    expect(log).toStrictEqual(['p1', 'p2', 'p3', 'M', 'p4', 'done', 'p5'])
  })

  it('runs a map after attempt one step into a separate promise chain', async () => {
    const log = await interleave(
      (l) =>
        AsyncIO.of(0)
          .attempt()
          .map(() => l.push('M')),
      3
    )
    expect(log).toStrictEqual(['p1', 'M', 'p2', 'done', 'p3'])
  })

  it('runs a map after a map that returns a promise three steps into a separate promise chain', async () => {
    const log = await interleave(
      (l) =>
        AsyncIO.of(0)
          .map(() => Promise.resolve(1))
          .map(() => l.push('M')),
      5
    )
    expect(log).toStrictEqual(['p1', 'p2', 'p3', 'M', 'p4', 'done', 'p5'])
  })

  it('interleaves a chain with binds beside a chain of maps', async () => {
    const log: string[] = []
    const withBinds = AsyncIO.of(0)
      .bind(() => AsyncIO.of(0))
      .map(() => log.push('a1'))
      .bind(() => AsyncIO.of(0))
      .map(() => log.push('a2'))
    const maps = AsyncIO.of(0)
      .map(() => log.push('b1'))
      .map(() => log.push('b2'))
    await AsyncIO.concurrently([withBinds, maps]).run()
    expect(log).toStrictEqual(['b1', 'b2', 'a1', 'a2'])
  })

  it('settles a chain of two maps two steps into a separate promise chain', async () => {
    const log = await interleave(
      () =>
        AsyncIO.of(0)
          .map((n) => n + 1)
          .map((n) => n + 1),
      4
    )
    expect(log).toStrictEqual(['p1', 'p2', 'done', 'p3', 'p4'])
  })

  it('rejects at once when the effect under two maps throws synchronously', async () => {
    const log = await interleave(
      () =>
        AsyncIO.from<number>(() => {
          throw new Error('sync')
        })
          .map((n) => n)
          .map((n) => n),
      4
    )
    expect(log).toStrictEqual(['rejected', 'p1', 'p2', 'p3', 'p4'])
  })

  it('runs a map after an attempt that captures a synchronous throw one step into a separate promise chain', async () => {
    const log = await interleave(
      (l) =>
        AsyncIO.from<number>(() => {
          throw new Error('sync')
        })
          .map((n) => n)
          .attempt()
          .map(() => l.push('M')),
      4
    )
    expect(log).toStrictEqual(['p1', 'M', 'p2', 'done', 'p3', 'p4'])
  })

  it('rejects three steps in when the first traverse item throws synchronously under a map', async () => {
    const log = await interleave(
      () =>
        AsyncIO.traverse([0], () =>
          AsyncIO.from<number>(() => {
            throw new Error('sync')
          }).map((n) => n)
        )
          .map((xs) => xs)
          .map((xs) => xs),
      6
    )
    expect(log).toStrictEqual(['p1', 'p2', 'p3', 'rejected', 'p4', 'p5', 'p6'])
  })

  it('rejects two steps in when traverse f throws for the first item', async () => {
    const log = await interleave(
      () =>
        AsyncIO.traverse([0, 1], (): AsyncIO<number> => {
          throw new Error('f')
        })
          .map((xs) => xs)
          .map((xs) => xs),
      6
    )
    expect(log).toStrictEqual(['p1', 'p2', 'rejected', 'p3', 'p4', 'p5', 'p6'])
  })

  it('runs a map over a Promise subclass from the effect one step after it resolves', async () => {
    class Tracked<T> extends Promise<T> {}
    const log = await interleave(
      (l) => AsyncIO.from(() => Tracked.resolve(1)).map(() => l.push('M')),
      4
    )
    expect(log).toStrictEqual(['M', 'p1', 'done', 'p2', 'p3', 'p4'])
  })

  it('returns the promise a bare from effect gives, a Promise subclass included', () => {
    class Tracked<T> extends Promise<T> {}
    const own = Tracked.resolve(1)
    expect(AsyncIO.from(() => own).run()).toBe(own)
  })
})

describe('AsyncIO.traverse with a monad of another kind', () => {
  it('rejects run with a TypeError when f returns something other than an AsyncIO', async () => {
    const io = AsyncIO.traverse(
      [1],
      () => IO.of(2) as unknown as AsyncIO<number>
    )
    await expect(io.run()).rejects.toBeInstanceOf(TypeError)
    await expect(io.run()).rejects.toThrow(
      'AsyncIO: every item must be an AsyncIO'
    )
  })

  it('rejects run with a TypeError when a sequence item is something other than an AsyncIO', async () => {
    const io = AsyncIO.sequence([
      AsyncIO.of(1),
      IO.of(2) as unknown as AsyncIO<number>,
    ])
    await expect(io.run()).rejects.toBeInstanceOf(TypeError)
    await expect(io.run()).rejects.toThrow(
      'AsyncIO: every item must be an AsyncIO'
    )
  })
})

describe('AsyncIO.mapConcurrently with a monad of another kind', () => {
  it('rejects run with a TypeError when f returns something other than an AsyncIO, and still calls f for every item', async () => {
    const f = vi.fn((n: number) =>
      n === 1 ? (IO.of(n) as unknown as AsyncIO<number>) : AsyncIO.of(n)
    )
    await expect(AsyncIO.mapConcurrently([1, 2, 3], f).run()).rejects.toThrow(
      new TypeError('AsyncIO: every item must be an AsyncIO')
    )
    expect(f.mock.calls).toStrictEqual([
      [1, 0],
      [2, 1],
      [3, 2],
    ])
  })

  it('rejects run with a TypeError when a concurrently item is something other than an AsyncIO, and still starts the others', async () => {
    const later = vi.fn(async () => 2)
    const io = AsyncIO.concurrently([
      IO.of(1) as unknown as AsyncIO<number>,
      AsyncIO.from(later),
    ])
    await expect(io.run()).rejects.toThrow(
      new TypeError('AsyncIO: every item must be an AsyncIO')
    )
    expect(later).toHaveBeenCalledTimes(1)
  })
})

describe('AsyncIO helpers laws', () => {
  // settle for any value type, for as and asUnit, which change it.
  const settleAny = (io: AsyncIO<unknown>) =>
    io.run().then(
      (v) => JSON.stringify(['ok', v]),
      (e: unknown) => JSON.stringify(['err', String(e)])
    )
  const sameSettle = async (
    x: AsyncIO<unknown>,
    y: AsyncIO<unknown>
  ): Promise<void> => {
    expect(await settleAny(x)).toBe(await settleAny(y))
  }
  const arbNested: fc.Arbitrary<AsyncIO<AsyncIO<number>>> = fc.oneof(
    arbAsyncIO.map((inner) => AsyncIO.of(inner)),
    arbAsyncIO.map((inner) => AsyncIO.from(async () => inner)),
    fc.string().map((s) => AsyncIO.failed<AsyncIO<number>>(new Error(s)))
  )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer(), (a) =>
        sameSettle(AsyncIO.join(AsyncIO.of(AsyncIO.of(a))), AsyncIO.of(a))
      )
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.asyncProperty(arbNested, (mm) =>
        sameSettle(
          AsyncIO.join(mm),
          mm.bind((x) => x)
        )
      )
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.asyncProperty(arbAsyncIO, fc.integer(), async (m, b) => {
        await sameSettle(
          m.as(b),
          m.map(() => b)
        )
        await sameSettle(
          m.asUnit(),
          m.map(() => undefined)
        )
      })
    )
  })

  it('failed settles the same as fromExcept of a failed Except', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (s) => {
        const error = new Error(s)
        await expect(AsyncIO.failed(error).run()).rejects.toBe(error)
        await sameSettle(
          AsyncIO.failed(error),
          AsyncIO.fromExcept(Except.failed(error))
        )
      })
    )
  })
})
