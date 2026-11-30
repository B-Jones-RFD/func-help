import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { Do, Reader } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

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
const probes = [0, ...fc.sample(fc.integer(), { numRuns: 10, seed: 1 })]
const sameOnProbes = (x: Reader<number, number>, y: Reader<number, number>) =>
  probes.every((e) => x.run(e) === y.run(e))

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
