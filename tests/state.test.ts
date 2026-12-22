import { describe, it, expect, vi } from 'vitest'
import * as fc from 'fast-check'
import { Do, IO, State } from '../src/index.js'
import {
  DEPTH,
  itObeysDoLaws,
  itObeysMonadLaws,
  thrownBy,
} from './test-utils.js'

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

describe('State.join', () => {
  it('threads the state through the outer step, then the inner one', () => {
    const nested = State.modify<number>((n) => n + 1).map(() =>
      State.modify<number>((n) => n * 10).map(() => 'v')
    )
    expect(State.join(nested).run(1)).toStrictEqual(['v', 20])
  })

  it('gives the inner step the state the outer step left', () => {
    const nested = State.modify<number>((n) => n + 2).map(() =>
      State.get<number>()
    )
    expect(State.join(nested).run(1)).toStrictEqual([3, 3])
  })
})

describe('State.as and State.asUnit', () => {
  it('replaces the value and keeps the state change', () => {
    const step = State.modify<number>((n) => n * 3)
    expect(step.as('b').run(2)).toStrictEqual(['b', 6])
    expect(State.get<number>().asUnit().run(2)).toStrictEqual([undefined, 2])
  })

  it('binds the replaced value in State.do', () => {
    const prog = State.do(function* () {
      const x = yield* State.modify<number>((n) => n + 1).as('b')
      return x
    })
    expect(prog.run(1)).toStrictEqual(['b', 2])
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

describe('State.do with a step that throws', () => {
  it('does not run a catch or finally around a step that throws', () => {
    const error = new Error('boom')
    const caught = vi.fn()
    const cleanup = vi.fn()
    const program = State.do(function* () {
      try {
        return yield* State.gets<number, number>(() => {
          throw error
        })
      } catch {
        caught()
        return 0
      } finally {
        cleanup()
      }
    })
    expect(thrownBy(() => program.run(0))).toBe(error)
    expect(caught).not.toHaveBeenCalled()
    expect(cleanup).not.toHaveBeenCalled()
  })
})

describe('State at depth', () => {
  const countdown = (n: number): State<number, void> =>
    n === 0
      ? State.of(undefined)
      : State.modify<number>((s) => s + 1).bind(() => countdown(n - 1))

  it('runs a recursive modify-and-bind loop DEPTH deep', () => {
    expect(countdown(DEPTH).exec(0)).toBe(DEPTH)
  })

  it('runs DEPTH chained maps', () => {
    let st = State.of<number, number>(0)
    for (let i = 0; i < DEPTH; i++) st = st.map((n) => n + 1)
    expect(st.eval(0)).toBe(DEPTH)
  })

  it('runs DEPTH chained binds built in a loop', () => {
    let st = State.of<number, number>(0)
    for (let i = 0; i < DEPTH; i++)
      st = st.bind((n) => State.modify<number>((s) => s + 1).map(() => n + 1))
    expect(st.run(0)).toStrictEqual([DEPTH, DEPTH])
  })

  it('gives the same pair from run, eval and exec at depth', () => {
    const st = countdown(DEPTH).bind(() => State.get<number>())
    expect(st.run(0)).toStrictEqual([DEPTH, DEPTH])
    expect(st.eval(0)).toBe(DEPTH)
    expect(st.exec(0)).toBe(DEPTH)
  })

  it('runs a State.do block that yields DEPTH times', () => {
    const st = State.do(function* () {
      for (let i = 0; i < DEPTH; i++) yield* State.modify<number>((s) => s + 1)
      return yield* State.get<number>()
    })
    expect(st.run(0)).toStrictEqual([DEPTH, DEPTH])
  })

  it('runs a recursive State.do loop DEPTH deep', () => {
    const loop = (n: number): State<number, number> =>
      State.do(function* () {
        if (n === 0) return yield* State.get<number>()
        yield* State.modify<number>((s) => s + 1)
        return yield* loop(n - 1)
      })
    expect(loop(DEPTH).eval(0)).toBe(DEPTH)
  })

  it('runs nothing while a deep chain is built, and every step again on each run', () => {
    let calls = 0
    let st = State.of<number, void>(undefined)
    for (let i = 0; i < DEPTH; i++)
      st = st.bind(() =>
        State.modify<number>((s) => {
          calls++
          return s + 1
        })
      )
    expect(calls).toBe(0)
    expect(st.exec(0)).toBe(DEPTH)
    expect(st.exec(0)).toBe(DEPTH)
    expect(calls).toBe(2 * DEPTH)
  })

  it('throws the same error object from run, eval and exec when the bottom of a deep loop throws', () => {
    const boom = new Error('boom')
    const loop = (n: number): State<number, void> =>
      n === 0
        ? State.modify<number>(() => {
            throw boom
          })
        : State.modify<number>((s) => s + 1).bind(() => loop(n - 1))
    const st = loop(DEPTH)
    const caught = (run: () => unknown): unknown => {
      try {
        run()
      } catch (e) {
        return e
      }
      return undefined
    }
    expect(caught(() => st.run(0))).toBe(boom)
    expect(caught(() => st.eval(0))).toBe(boom)
    expect(caught(() => st.exec(0))).toBe(boom)
  })
})

describe('State.bind with a monad of another kind', () => {
  it('throws a TypeError from run, eval and exec when a bind step returns something other than a State', () => {
    const st = State.of<number, number>(1).bind(
      () => IO.of(2) as unknown as State<number, number>
    )
    const error = new TypeError('State#bind: f must return a State')
    expect(() => st.run(0)).toThrow(error)
    expect(() => st.eval(0)).toThrow(error)
    expect(() => st.exec(0)).toThrow(error)
  })
})

describe('State helpers laws', () => {
  // Compares on every probe state, for any value type.
  const sameOnProbes = (x: State<number, unknown>, y: State<number, unknown>) =>
    probes.every((s) => JSON.stringify(x.run(s)) === JSON.stringify(y.run(s)))
  const arbNested: fc.Arbitrary<State<number, State<number, number>>> =
    fc.oneof(
      fc
        .tuple(arbState, arbState)
        .map(([outer, inner]) => outer.map(() => inner)),
      arbState.map((inner) =>
        State.gets<number, State<number, number>>(() => inner)
      )
    )

  it('join of of of a equals of a', async () => {
    await fc.assert(
      fc.property(fc.integer(), (a) =>
        sameOnProbes(
          State.join(
            State.of<number, State<number, number>>(State.of<number, number>(a))
          ),
          State.of<number, number>(a)
        )
      )
    )
  })

  it('join equals bind with identity', async () => {
    await fc.assert(
      fc.property(arbNested, (mm) =>
        sameOnProbes(
          State.join(mm),
          mm.bind((x) => x)
        )
      )
    )
  })

  it('as equals map to a constant, and asUnit equals map to undefined', async () => {
    await fc.assert(
      fc.property(
        arbState,
        fc.integer(),
        (m, b) =>
          sameOnProbes(
            m.as(b),
            m.map(() => b)
          ) &&
          sameOnProbes(
            m.asUnit(),
            m.map(() => undefined)
          )
      )
    )
  })
})
