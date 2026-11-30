import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { Either, StateT, type Monad, type StatePair } from '../src/index.js'
import { itObeysDoLaws, itObeysMonadLaws } from './test-utils.js'

const ofEither = <T>(t: T): Monad<T> => Either.of(t)

/** Fold the wrapped Either into a plain value toStrictEqual can compare. */
const settle = <T>(m: Monad<T>) =>
  (m as Either<string, T>).fold<{ left: string } | { right: T }>(
    (l) => ({ left: l }),
    (r) => ({ right: r })
  )

type View =
  readonly ['left', string] | readonly ['right', StatePair<number, number>]
const view = (m: Monad<StatePair<number, number>>) =>
  (m as Either<string, StatePair<number, number>>).fold<View>(
    (l) => ['left', l],
    (r) => ['right', r]
  )

const arbStateT: fc.Arbitrary<StateT<number, number>> = fc.oneof(
  fc.integer().map((n) => StateT.of<number, number>(n, ofEither)),
  fc.func(fc.integer()).map((f) => StateT.gets<number, number>(f, ofEither)),
  fc
    .tuple(fc.integer(), fc.integer())
    .map(([s, a]) => StateT.put<number>(s, ofEither).map(() => a)),
  fc
    .func(fc.integer())
    .map((f) =>
      StateT.modify<number>(f, ofEither).bind(() =>
        StateT.get<number>(ofEither)
      )
    ),
  fc
    .string()
    .map((s) =>
      StateT.lift<number, number>(Either.left<string, number>(s), ofEither)
    )
)

const probes = [0, 1, -7, 42]

describe('StateT laws', () => {
  itObeysMonadLaws({
    of: (a) => StateT.of<number, number>(a, ofEither),
    arb: arbStateT,
    equals: (x, y) =>
      probes.every(
        (s) => JSON.stringify(view(x.run(s))) === JSON.stringify(view(y.run(s)))
      ),
  })
  itObeysDoLaws({
    of: (a) => StateT.of<number, number>(a, ofEither),
    arb: arbStateT,
    equals: (x, y) =>
      probes.every(
        (s) => JSON.stringify(view(x.run(s))) === JSON.stringify(view(y.run(s)))
      ),
    do: (block) => StateT.do(block, ofEither),
  })
})

describe('StateT.of', () => {
  it('returns the value and leaves the state unchanged', () => {
    const st = StateT.of<number, string>('a', ofEither)
    expect(settle(st.run(5))).toStrictEqual({ right: ['a', 5] })
  })
})

describe('StateT.lift', () => {
  it('pairs a Right value with the current state', () => {
    const st = StateT.lift<number, string>(Either.of('a'), ofEither)
    expect(settle(st.run(3))).toStrictEqual({ right: ['a', 3] })
  })

  it('short-circuits the rest of the chain on a Left', () => {
    const next = vi.fn((n: number) => StateT.of<number, number>(n, ofEither))
    const st = StateT.lift<number, number>(
      Either.left<string, number>('boom'),
      ofEither
    ).bind(next)
    expect(settle(st.run(3))).toStrictEqual({ left: 'boom' })
    expect(next).not.toHaveBeenCalled()
  })
})

describe('StateT.get', () => {
  it('returns the current state as the value', () => {
    const st = StateT.get<number>(ofEither)
    expect(settle(st.run(7))).toStrictEqual({ right: [7, 7] })
  })
})

describe('StateT.put', () => {
  it('replaces the state and returns undefined', () => {
    const st = StateT.put<number>(9, ofEither)
    expect(settle(st.run(1))).toStrictEqual({ right: [undefined, 9] })
  })
})

describe('StateT.modify', () => {
  it('transforms the state and returns undefined', () => {
    const st = StateT.modify<number>((n) => n * 2, ofEither)
    expect(settle(st.run(4))).toStrictEqual({ right: [undefined, 8] })
  })

  it('does not call f until the StateT is run', () => {
    const f = vi.fn((n: number) => n + 1)
    const st = StateT.modify<number>(f, ofEither)
    expect(f).not.toHaveBeenCalled()
    st.run(1)
    expect(f).toHaveBeenCalledOnce()
    expect(f).toHaveBeenCalledWith(1)
  })

  it('throws from run, not from construction, when f throws', () => {
    const error = new Error('bad state')
    const st = StateT.modify<number>(() => {
      throw error
    }, ofEither)
    expect(() => st.run(0)).toThrow(error)
    expect(() => st.eval(0)).toThrow(error)
    expect(() => st.exec(0)).toThrow(error)
  })
})

describe('StateT.gets', () => {
  it('projects a value from the state and leaves the state unchanged', () => {
    const st = StateT.gets<number, string>((n) => `n=${n}`, ofEither)
    expect(settle(st.run(2))).toStrictEqual({ right: ['n=2', 2] })
  })

  it('does not call f until the StateT is run', () => {
    const f = vi.fn((n: number) => n * 10)
    const st = StateT.gets<number, number>(f, ofEither)
    expect(f).not.toHaveBeenCalled()
    st.run(3)
    expect(f).toHaveBeenCalledOnce()
    expect(f).toHaveBeenCalledWith(3)
  })
})

describe('StateT#map', () => {
  it('maps the value and keeps the state', () => {
    const st = StateT.get<number>(ofEither).map((n) => n + 100)
    expect(settle(st.run(1))).toStrictEqual({ right: [101, 1] })
  })

  it('does not call f until the StateT is run', () => {
    const f = vi.fn((n: number) => n)
    const st = StateT.get<number>(ofEither).map(f)
    expect(f).not.toHaveBeenCalled()
    st.run(1)
    expect(f).toHaveBeenCalledOnce()
  })

  it('throws from run when f throws', () => {
    const error = new Error('bad map')
    const st = StateT.get<number>(ofEither).map(() => {
      throw error
    })
    expect(() => st.run(0)).toThrow(error)
  })
})

describe('StateT#bind', () => {
  it('threads the state from one step to the next', () => {
    const st = StateT.modify<number>((n) => n + 1, ofEither)
      .bind(() => StateT.get<number>(ofEither))
      .bind((n) => StateT.put<number>(n * 10, ofEither).map(() => n))
    expect(settle(st.run(1))).toStrictEqual({ right: [2, 20] })
  })

  it('runs the program from the JSDoc example', () => {
    const increment = StateT.modify<number>((n) => n + 1, ofEither)
    const getCount = StateT.get<number>(ofEither)
    const writeLog = () =>
      StateT.lift<number, void>(ofEither<void>(undefined), ofEither)
    const program = increment
      .bind(() => writeLog())
      .bind(() => increment)
      .bind(() => writeLog())
      .bind(() => getCount)
    expect(settle(program.run(0))).toStrictEqual({ right: [2, 2] })
  })

  it('stops at a Left from a later step', () => {
    const after = vi.fn(() => StateT.get<number>(ofEither))
    const st = StateT.get<number>(ofEither)
      .bind(() =>
        StateT.lift<number, number>(Either.left<string, number>('no'), ofEither)
      )
      .bind(after)
    expect(settle(st.run(1))).toStrictEqual({ left: 'no' })
    expect(after).not.toHaveBeenCalled()
  })

  it('passes the value to the next step', () => {
    const st = StateT.get<number>(ofEither).bind((n) =>
      StateT.put<number>(n + 5, ofEither).map(() => n)
    )
    expect(settle(st.run(1))).toStrictEqual({ right: [1, 6] })
  })

  it('runs the bind example from the JSDoc', () => {
    const tenfold = StateT.get<number>(ofEither).bind((n) =>
      StateT.put<number>(n * 10, ofEither)
    )
    expect(settle(tenfold.run(3))).toStrictEqual({ right: [undefined, 30] })
  })
})

describe('StateT#run, #eval and #exec', () => {
  const st = StateT.modify<number>((n) => n + 1, ofEither).bind(() =>
    StateT.gets<number, string>((n) => `count ${n}`, ofEither)
  )

  it('run returns the value and the final state', () => {
    expect(settle(st.run(0))).toStrictEqual({ right: ['count 1', 1] })
  })

  it('eval returns only the value', () => {
    expect(settle(st.eval(0))).toStrictEqual({ right: 'count 1' })
  })

  it('exec returns only the final state', () => {
    expect(settle(st.exec(0))).toStrictEqual({ right: 1 })
  })

  it('can be run again from a different initial state', () => {
    expect(settle(st.run(0))).toStrictEqual({ right: ['count 1', 1] })
    expect(settle(st.run(10))).toStrictEqual({ right: ['count 11', 11] })
  })

  it('eval and exec keep a Left', () => {
    const failed = StateT.lift<number, number>(
      Either.left<string, number>('err'),
      ofEither
    )
    expect(settle(failed.eval(0))).toStrictEqual({ left: 'err' })
    expect(settle(failed.exec(0))).toStrictEqual({ left: 'err' })
  })
})

describe('StateT.do', () => {
  it('threads the state and binds each value', () => {
    const counter = StateT.do(function* () {
      yield* StateT.modify<number>((n) => n + 1, ofEither)
      const count = yield* StateT.get<number>(ofEither)
      return count * 10
    }, ofEither)
    expect(view(counter.run(1))).toStrictEqual(['right', [20, 2]])
    expect(view(counter.run(1))).toStrictEqual(['right', [20, 2]])
  })

  it('stops at a lifted Left; code after it never runs', () => {
    const after = vi.fn()
    const prog = StateT.do(function* () {
      const n = yield* StateT.lift<number, number>(
        Either.left<string, number>('no'),
        ofEither
      )
      after()
      return n
    }, ofEither)
    expect(settle(prog.run(1))).toStrictEqual({ left: 'no' })
    expect(after).not.toHaveBeenCalled()
  })

  it('runs nothing until run', () => {
    const beforeFirstYield = vi.fn()
    const prog = StateT.do(function* () {
      beforeFirstYield()
      return yield* StateT.get<number>(ofEither)
    }, ofEither)
    expect(beforeFirstYield).not.toHaveBeenCalled()
    expect(view(prog.run(4))).toStrictEqual(['right', [4, 4]])
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('throws a block error when run over Either', () => {
    const boom = new Error('boom')
    const prog = StateT.do(function* () {
      yield* StateT.get<number>(ofEither)
      throw boom
    }, ofEither)
    expect(() => prog.run(0)).toThrow(boom)
  })
})
