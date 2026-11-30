import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { Do, State } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

const arbState: fc.Arbitrary<State<number, number>> = fc.oneof(
  fc.integer().map((n) => State.of<number, number>(n)),
  fc.func(fc.integer()).map((f) => State.gets<number, number>(f)),
  fc
    .tuple(fc.func(fc.integer()), fc.integer())
    .map(([f, n]) => State.modify<number>(f).map(() => n))
)
const probes = [0, 1, -7, 42]

describe('State laws', () => {
  itObeysMonadLaws({
    of: (a) => State.of<number, number>(a),
    arb: arbState,
    equals: (x, y) =>
      probes.every(
        (s) => JSON.stringify(x.run(s)) === JSON.stringify(y.run(s))
      ),
  })
  itObeysDoLaws({
    of: (a) => State.of<number, number>(a),
    arb: arbState,
    equals: (x, y) =>
      probes.every(
        (s) => JSON.stringify(x.run(s)) === JSON.stringify(y.run(s))
      ),
    do: (block) => State.do(block),
  })
})

describe('State.of', () => {
  it('yields the value and leaves the state unchanged', () => {
    expect(State.of<number, string>('a').run(5)).toStrictEqual(['a', 5])
  })

  it('works when called detached from the class', () => {
    const of = State.of
    expect(of<number, number>(1).run(0)).toStrictEqual([1, 0])
  })

  it('can be passed to Do.with to build a block that runs', () => {
    const DoState = Do.with(State.of)
    const program = DoState(function* () {
      const a: number = yield State.of<number, number>(1)
      yield State.modify<number>((n) => n + a)
      const s: number = yield State.get<number>()
      return a + s
    }) as State<number, number>
    expect(program.run(10)).toStrictEqual([12, 11])
  })
})

describe('State', () => {
  type CounterState = number

  const increment = State.modify<CounterState>((n) => n + 1)
  const getCount = State.get<CounterState>()

  const program = increment.bind(() => increment).bind(() => getCount)

  it('should pass with correct data', () => {
    const expected = 2
    const [result, finalState] = program.run(0)

    expect(result).toStrictEqual(expected)
    expect(finalState).toStrictEqual(expected)
  })
})

describe('State.put', () => {
  it('replaces the state and yields undefined', () => {
    expect(State.put<number>(9).run(5)).toStrictEqual([undefined, 9])
  })

  it('ignores the incoming state', () => {
    const program = State.modify<number>((n) => n * 100).bind(() =>
      State.put<number>(3)
    )
    expect(program.exec(5)).toBe(3)
  })
})

describe('State.gets', () => {
  it('projects a value from the state without changing it', () => {
    const program = State.gets<{ count: number }, string>((s) =>
      String(s.count)
    )
    const initial = { count: 4 }
    const [value, finalState] = program.run(initial)
    expect(value).toBe('4')
    expect(finalState).toBe(initial)
  })
})

describe('State.map', () => {
  it('transforms the value and keeps the state from the source', () => {
    const program = State.modify<number>((n) => n + 1)
      .bind(() => State.get<number>())
      .map((n) => n * 10)
    expect(program.run(1)).toStrictEqual([20, 2])
  })
})

describe('State.bind', () => {
  it('threads the state into the next step', () => {
    const program = State.get<number>().bind((n) =>
      State.put<number>(n + 5).map(() => n)
    )
    expect(program.run(2)).toStrictEqual([2, 7])
  })
})

describe('State.eval and State.exec', () => {
  const program = State.modify<number>((n) => n + 3).bind(() =>
    State.gets<number, string>((n) => `n=${n}`)
  )

  it('eval returns the result only', () => {
    expect(program.eval(1)).toBe('n=4')
  })

  it('exec returns the final state only', () => {
    expect(program.exec(1)).toBe(4)
  })
})

describe('State.toFunction', () => {
  it('returns a function that runs the computation', () => {
    const program = State.modify<number>((n) => n * 2).map(() => 'done')
    const f = program.toFunction()
    expect(f(3)).toStrictEqual(['done', 6])
    expect(f(5)).toStrictEqual(program.run(5))
  })
})

describe('State throw behaviour', () => {
  const boom = new Error('boom')
  const thrower = (): never => {
    throw boom
  }

  it('does not call the mapper when map builds the State', () => {
    const f = vi.fn(thrower)
    expect(() => State.of<number, number>(1).map(f)).not.toThrow()
    expect(f).not.toHaveBeenCalled()
  })

  it('throws a mapper error from run, eval and exec', () => {
    const program = State.of<number, number>(1).map(thrower)
    expect(() => program.run(0)).toThrow(boom)
    expect(() => program.eval(0)).toThrow(boom)
    expect(() => program.exec(0)).toThrow(boom)
  })

  it('does not call the function when modify builds the State', () => {
    const f = vi.fn(thrower)
    expect(() => State.modify<number>(f)).not.toThrow()
    expect(f).not.toHaveBeenCalled()
  })

  it('throws a modify error from run, eval and exec', () => {
    const program = State.modify<number>(thrower)
    expect(() => program.run(0)).toThrow(boom)
    expect(() => program.eval(0)).toThrow(boom)
    expect(() => program.exec(0)).toThrow(boom)
  })

  it('defers a gets error to run', () => {
    const f = vi.fn(thrower)
    const program = State.gets<number, number>(f)
    expect(f).not.toHaveBeenCalled()
    expect(() => program.run(0)).toThrow(boom)
  })

  it('throws a bind continuation error from run, not when built', () => {
    const f = vi.fn(thrower)
    const program = State.of<number, number>(1).bind(f)
    expect(f).not.toHaveBeenCalled()
    expect(() => program.run(0)).toThrow(boom)
  })
})

describe('State.do', () => {
  const counter = () =>
    State.do(function* () {
      yield* State.modify<number>((n) => n + 1)
      yield* State.modify<number>((n) => n * 10)
      const count = yield* State.get<number>()
      return count + 1
    })

  it('threads the state and gives equal pairs on every run', () => {
    const prog = counter()
    expect(prog.run(1)).toStrictEqual([21, 20])
    expect(prog.run(1)).toStrictEqual([21, 20])
  })

  it('runs nothing until run', () => {
    const beforeFirstYield = vi.fn()
    const prog = State.do(function* () {
      beforeFirstYield()
      return yield* State.get<number>()
    })
    expect(beforeFirstYield).not.toHaveBeenCalled()
    expect(prog.eval(4)).toBe(4)
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('throws a block error from run, not from the do call', () => {
    const boom = new Error('boom')
    const prog = State.do(function* () {
      yield* State.get<number>()
      throw boom
    })
    expect(() => prog.run(0)).toThrow(boom)
  })
})
