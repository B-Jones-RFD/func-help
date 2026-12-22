import { describe, it, expect, vi } from 'vitest'
import * as fc from 'fast-check'
import { Do, IO, Reader } from '../src/index.js'
import {
  DEPTH,
  itObeysDoLaws,
  itObeysMonadLaws,
  thrownBy,
} from './test-utils.js'

type Env = { baseUrl: string; debug: boolean }
const env: Env = { baseUrl: 'https://api.test', debug: false }

describe('Reader constructors', () => {
  it('of yields its value for any environment', () => {
    const r = Reader.of<Env, number>(3)
    expect(r.run(env)).toBe(3)
    expect(r.run({ baseUrl: 'other', debug: true })).toBe(3)
  })

  it('ask yields the environment it is run with', () => {
    expect(Reader.ask<Env>().run(env)).toBe(env)
  })

  it('asks yields a value derived from the environment', () => {
    expect(Reader.asks((e: Env) => e.baseUrl).run(env)).toBe('https://api.test')
  })
})

describe('Reader laziness', () => {
  it('asks does not call f when built, and calls it once per run', () => {
    const f = vi.fn((e: Env) => e.baseUrl)
    const r = Reader.asks(f)
    expect(f).not.toHaveBeenCalled()
    r.run(env)
    expect(f).toHaveBeenCalledTimes(1)
    expect(f).toHaveBeenCalledWith(env)
    r.run(env)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('gives a different result for a different environment', () => {
    const r = Reader.asks((e: Env) => e.baseUrl)
    expect(r.run(env)).toBe('https://api.test')
    expect(r.run({ baseUrl: 'https://prod.test', debug: false })).toBe(
      'https://prod.test'
    )
  })
})

describe('Reader throws', () => {
  it('throws from run, not from asks, when f throws', () => {
    const boom = new Error('boom')
    const r = Reader.asks((): number => {
      throw boom
    })
    expect(() => r.run(env)).toThrow(boom)
  })
})

describe('Reader.map and Reader.bind', () => {
  it('map transforms the value', () => {
    expect(
      Reader.asks((e: Env) => e.baseUrl)
        .map((u) => u.length)
        .run(env)
    ).toBe('https://api.test'.length)
  })

  it('bind passes the same environment to the next reader', () => {
    const r = Reader.of<Env, number>(1).bind(() => Reader.ask<Env>())
    expect(r.run(env)).toBe(env)
  })

  it('runs the chain again for each environment, calling nothing when built', () => {
    const mapper = vi.fn((u: string) => u.toUpperCase())
    const next = vi.fn((u: string) =>
      Reader.asks((e: Env) => (e.debug ? `${u}!` : u))
    )
    const r = Reader.asks((e: Env) => e.baseUrl)
      .map(mapper)
      .bind(next)
    expect(mapper).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
    expect(r.run({ baseUrl: 'a', debug: false })).toBe('A')
    expect(r.run({ baseUrl: 'b', debug: true })).toBe('B!')
    expect(mapper).toHaveBeenCalledTimes(2)
    expect(next).toHaveBeenCalledTimes(2)
  })

  it('throws from run, not from map, when f throws', () => {
    const boom = new Error('boom')
    const r = Reader.of<Env, number>(1).map((): number => {
      throw boom
    })
    expect(() => r.run(env)).toThrow(boom)
  })

  it('throws from run, not from bind, when f throws', () => {
    const boom = new Error('boom')
    const r = Reader.of<Env, number>(1).bind((): Reader<Env, number> => {
      throw boom
    })
    expect(() => r.run(env)).toThrow(boom)
  })
})

describe('Reader.join', () => {
  it('runs both layers with the environment given to run', () => {
    const seen: Env[] = []
    const nested = Reader.asks((outer: Env) => {
      seen.push(outer)
      return Reader.asks((inner: Env) => {
        seen.push(inner)
        return inner.baseUrl
      })
    })
    expect(Reader.join(nested).run(env)).toBe(env.baseUrl)
    expect(seen).toStrictEqual([env, env])
    expect(seen[0]).toBe(env)
    expect(seen[1]).toBe(env)
  })

  it("doesn't pass an outer local on to the inner layer", () => {
    const nested = Reader.asks((outer: Env) =>
      Reader.asks((inner: Env) => [outer.debug, inner.debug])
    ).local((e: Env) => ({ ...e, debug: true }))
    expect(Reader.join(nested).run(env)).toStrictEqual([true, false])
  })
})

describe('Reader.as and Reader.asUnit', () => {
  it('replaces the value and still passes the environment to the source', () => {
    const spy = vi.fn((e: Env) => e.debug)
    const source = Reader.asks(spy)
    expect(source.as('b').run(env)).toBe('b')
    expect(source.asUnit().run(env)).toBeUndefined()
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenNthCalledWith(1, env)
    expect(spy).toHaveBeenNthCalledWith(2, env)
  })

  it('binds the replaced value in Reader.do', () => {
    const prog = Reader.do(function* () {
      const x = yield* Reader.asks((e: Env) => e.debug).as('b')
      return x
    })
    expect(prog.run(env)).toBe('b')
  })
})

describe('Reader.local', () => {
  type Counter = { n: number; trail: string }

  it('runs this reader with the modified environment', () => {
    const r = Reader.asks((e: Counter) => e.n).local((e) => ({ ...e, n: 2 }))
    expect(r.run({ n: 1, trail: '' })).toBe(2)
  })

  it('leaves a later step in the same chain with the original environment', () => {
    const original: Counter = { n: 1, trail: '' }
    const inner = Reader.asks((e: Counter) => e.n)
    const r = inner
      .local((e) => ({ ...e, n: 2 }))
      .bind((n) => Reader.ask<Counter>().map((e) => [n, e] as const))
    const [n, seen] = r.run(original)
    expect(n).toBe(2)
    expect(seen).toBe(original)
    expect(original).toStrictEqual({ n: 1, trail: '' })
  })

  it('applies nested calls outer first: m.local(f).local(g) sees f(g(env))', () => {
    const m = Reader.asks((e: Counter) => e.trail)
    const f = (e: Counter) => ({ ...e, trail: `${e.trail}f` })
    const g = (e: Counter) => ({ ...e, trail: `${e.trail}g` })
    expect(m.local(f).local(g).run({ n: 0, trail: '' })).toBe('gf')
  })

  it('calls f once per run and not when built', () => {
    const f = vi.fn((e: Counter) => e)
    const r = Reader.asks((e: Counter) => e.n).local(f)
    expect(f).not.toHaveBeenCalled()
    r.run({ n: 1, trail: '' })
    r.run({ n: 2, trail: '' })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('throws from run, not from local, when f throws', () => {
    const boom = new Error('boom')
    const r = Reader.asks((e: Counter) => e.n).local((): Counter => {
      throw boom
    })
    expect(() => r.run({ n: 1, trail: '' })).toThrow(boom)
  })
})

describe('Reader.do', () => {
  type AppEnv = { baseUrl: string; log: (msg: string) => void }
  const url = (path: string) =>
    Reader.asks((e: AppEnv) => `${e.baseUrl}${path}`)

  const program = Reader.do(function* () {
    const u = yield* url('/users')
    const e = yield* Reader.ask<AppEnv>()
    e.log(`GET ${u}`)
    return u
  })

  it('binds each step and runs it with the environment given to run', () => {
    const log = vi.fn()
    expect(program.run({ baseUrl: 'https://api.test', log })).toBe(
      'https://api.test/users'
    )
    expect(log).toHaveBeenCalledWith('GET https://api.test/users')
  })

  it('gives a different result for a different environment, logging once per run', () => {
    const log = vi.fn()
    expect(program.run({ baseUrl: 'https://a.test', log })).toBe(
      'https://a.test/users'
    )
    expect(program.run({ baseUrl: 'https://b.test', log })).toBe(
      'https://b.test/users'
    )
    expect(log).toHaveBeenCalledTimes(2)
  })

  it('runs nothing until run, and starts the block afresh on each run', () => {
    const before = vi.fn()
    const r = Reader.do(function* () {
      before()
      return yield* Reader.asks((e: Env) => e.debug)
    })
    expect(before).not.toHaveBeenCalled()
    expect(r.run(env)).toBe(false)
    expect(r.run({ ...env, debug: true })).toBe(true)
    expect(before).toHaveBeenCalledTimes(2)
  })

  it('applies local only to the step it is called on', () => {
    const r = Reader.do(function* () {
      const inner = yield* Reader.asks((e: Env) => e.baseUrl).local((e) => ({
        ...e,
        baseUrl: 'inner',
      }))
      const outer = yield* Reader.asks((e: Env) => e.baseUrl)
      return [inner, outer]
    })
    expect(r.run(env)).toStrictEqual(['inner', 'https://api.test'])
  })

  it('throws from run, not from Reader.do, when the block throws', () => {
    const boom = new Error('boom')
    const r = Reader.do(function* () {
      yield* Reader.ask<Env>()
      throw boom
    })
    expect(() => r.run(env)).toThrow(boom)
  })

  it('returns the value of a block that yields nothing', () => {
    expect(
      Reader.do(function* () {
        return 7
      }).run(env)
    ).toBe(7)
  })
})

const arbReader: fc.Arbitrary<Reader<number, number>> = fc.oneof(
  fc.integer().map((n) => Reader.of<number, number>(n)),
  fc.func<[number], number>(fc.integer()).map((f) => Reader.asks(f)),
  fc
    .func<[number], number>(fc.integer())
    .map((f) => Reader.ask<number>().map(f)),
  fc
    .tuple(
      fc.func<[number], number>(fc.integer()),
      fc.func<[number], number>(fc.integer())
    )
    .map(([f, g]) => Reader.asks(f).local(g))
)
// Readers are compared by running both on each of these environments: 0 and
// ten drawn once from a fixed seed, so every run uses the same ones.
const probes = [0, ...(await fc.sample(fc.integer(), { numRuns: 10, seed: 1 }))]
const sameOnProbes = (x: Reader<number, number>, y: Reader<number, number>) =>
  probes.every((e) => x.run(e) === y.run(e))

describe('Reader.do with a step that throws', () => {
  it('does not run a catch or finally around a step that throws', () => {
    const error = new Error('boom')
    const caught = vi.fn()
    const cleanup = vi.fn()
    const program = Reader.do(function* () {
      try {
        return yield* Reader.asks<Env, number>(() => {
          throw error
        })
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    expect(thrownBy(() => program.run(env))).toBe(error)
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
  })
})

describe('Reader laws', () => {
  itObeysMonadLaws({
    of: (a) => Reader.of<number, number>(a),
    arb: arbReader,
    equals: sameOnProbes,
  })
  itObeysDoLaws({
    of: (a) => Reader.of<number, number>(a),
    arb: arbReader,
    equals: sameOnProbes,
    do: (block) => Reader.do(block),
  })
})

describe('Reader.of detached', () => {
  it('works without its class as this', () => {
    const of = Reader.of
    expect(of<number, string>('x').run(1)).toBe('x')
  })

  it('can be passed to Do.with to build a block that runs', () => {
    const DoReader = Do.with(Reader.of)
    const program = DoReader(function* () {
      const a: number = yield Reader.of<number, number>(1)
      const e: number = yield Reader.ask<number>()
      return a + e
    }) as Reader<number, number>
    expect(program.run(10)).toBe(11)
    expect(program.run(20)).toBe(21)
  })
})

describe('Reader at depth', () => {
  type N = { n: number }

  it('runs DEPTH chained maps', () => {
    let r = Reader.of<N, number>(0)
    for (let i = 0; i < DEPTH; i++) r = r.map((k) => k + 1)
    expect(r.run({ n: 0 })).toBe(DEPTH)
  })

  it('runs a recursive bind loop DEPTH deep', () => {
    const loop = (k: number): Reader<N, number> =>
      k === 0
        ? Reader.asks((e: N) => e.n)
        : Reader.of<N, number>(k).bind(() => loop(k - 1).map((x) => x + 1))
    expect(loop(DEPTH).run({ n: 0 })).toBe(DEPTH)
  })

  it('runs DEPTH nested local calls', () => {
    let r = Reader.asks((e: N) => e.n)
    for (let i = 0; i < DEPTH; i++) r = r.local((e: N) => ({ n: e.n + 1 }))
    expect(r.run({ n: 0 })).toBe(DEPTH)
  })

  it('restores the environment after each local scope at depth', () => {
    const original: N = { n: 0 }
    let r = Reader.of<N, number>(0)
    for (let i = 0; i < DEPTH; i++)
      r = r.bind((count) =>
        Reader.asks((e: N) => e.n)
          .local((e: N) => ({ n: e.n + 1 }))
          .bind((inner) =>
            Reader.ask<N>().map((e) => (e === original ? count + inner : -1))
          )
      )
    expect(r.run(original)).toBe(DEPTH)
  })

  it('runs a Reader.do block that yields DEPTH times', () => {
    const r = Reader.do(function* () {
      let sum = 0
      for (let i = 0; i < DEPTH; i++) sum += yield* Reader.asks((e: N) => e.n)
      return sum
    })
    expect(r.run({ n: 1 })).toBe(DEPTH)
  })

  it('runs a recursive Reader.do loop DEPTH deep', () => {
    const loop = (k: number): Reader<N, number> =>
      Reader.do(function* () {
        const step = yield* Reader.asks((e: N) => e.n)
        if (k === 0) return 0
        const rest = yield* loop(k - 1)
        return rest + step
      })
    expect(loop(DEPTH).run({ n: 1 })).toBe(DEPTH)
  })

  it('runs nothing while a deep chain is built, and every step again on each run', () => {
    let calls = 0
    let r = Reader.asks((e: N) => e.n)
    for (let i = 0; i < DEPTH; i++)
      r = r.map((k) => {
        calls++
        return k + 1
      })
    expect(calls).toBe(0)
    expect(r.run({ n: 0 })).toBe(DEPTH)
    expect(r.run({ n: 1 })).toBe(DEPTH + 1)
    expect(calls).toBe(2 * DEPTH)
  })

  it('throws the same error object from run when the bottom of a deep loop throws', () => {
    const boom = new Error('boom')
    const loop = (k: number): Reader<N, number> =>
      k === 0
        ? Reader.asks((): number => {
            throw boom
          })
        : Reader.of<N, number>(k).bind(() => loop(k - 1))
    let caught: unknown
    try {
      loop(DEPTH).run({ n: 0 })
    } catch (e) {
      caught = e
    }
    expect(caught).toBe(boom)
  })
})

describe('Reader.bind with a monad of another kind', () => {
  it('throws a TypeError from run when a bind step returns something other than a Reader', () => {
    const r = Reader.of<Env, number>(1).bind(
      () => IO.of(2) as unknown as Reader<Env, number>
    )
    expect(() => r.run(env)).toThrow(
      new TypeError('Reader#bind: f must return a Reader')
    )
  })
})

describe('Reader helpers laws', () => {
  // sameOnProbes for any value type, for as and asUnit, which change it.
  const sameAnyOnProbes = (
    x: Reader<number, unknown>,
    y: Reader<number, unknown>
  ) => probes.every((e) => Object.is(x.run(e), y.run(e)))
  const arbNested: fc.Arbitrary<Reader<number, Reader<number, number>>> =
    fc.oneof(
      fc
        .tuple(arbReader, arbReader)
        .map(([outer, inner]) => outer.map(() => inner)),
      arbReader.map((inner) =>
        Reader.asks((e: number) => inner.map((n) => n + e))
      )
    )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.property(fc.integer(), (a) =>
        sameOnProbes(
          Reader.join(
            Reader.of<number, Reader<number, number>>(
              Reader.of<number, number>(a)
            )
          ),
          Reader.of<number, number>(a)
        )
      )
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.property(arbNested, (mm) =>
        sameOnProbes(
          Reader.join(mm),
          mm.bind((x) => x)
        )
      )
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.property(
        arbReader,
        fc.integer(),
        (m, b) =>
          sameAnyOnProbes(
            m.as(b),
            m.map(() => b)
          ) &&
          sameAnyOnProbes(
            m.asUnit(),
            m.map(() => undefined)
          )
      )
    )
  })
})
