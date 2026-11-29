import { vi, describe, it, expect } from 'vitest'
import { Do, Either, IO, State } from '../src/index.js'

describe('Do with IO', () => {
  const DoIO = Do.with(IO.of)

  it('does not enter the generator before run', () => {
    const beforeFirstYield = vi.fn()

    const prog = DoIO(function* () {
      beforeFirstYield()
      const a: number = yield IO.of(1)
      return a
    }) as IO<number>

    expect(beforeFirstYield).toHaveBeenCalledTimes(0)
    expect(prog.run()).toStrictEqual(1)
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('gives the same result and repeats the effects on every run', () => {
    const effect = vi.fn(() => 2)

    const prog = DoIO(function* () {
      const a: number = yield IO.of(1)
      const b: number = yield IO.from(effect)
      return a + b
    }) as IO<number>

    expect(prog.run()).toStrictEqual(3)
    expect(prog.run()).toStrictEqual(3)
    expect(effect).toHaveBeenCalledTimes(2)
  })
})

describe('Do with Either', () => {
  const DoEither = Do.with(Either.of)

  it('short-circuits on a left and skips the rest of the block', () => {
    const afterLeft = vi.fn()

    const prog = DoEither(function* () {
      const a: number = yield Either.right<number, string>(1)
      yield Either.left<string, number>('boom')
      afterLeft()
      return a
    }) as Either<string, number>

    const result = prog.fold(
      (err) => `Error: ${err}`,
      (value) => `Value: ${value}`
    )

    expect(result).toStrictEqual('Error: boom')
    expect(afterLeft).toHaveBeenCalledTimes(0)
  })
})

describe('Do with State', () => {
  const DoState = Do.with(<T>(v: T) => State.return<number, T>(v))

  it('threads state and gives equal pairs on every run', () => {
    const prog = DoState(function* () {
      yield State.modify<number>((n) => n + 1)
      yield State.modify<number>((n) => n * 10)
      const count: number = yield State.get<number>()
      return count + 1
    }) as State<number, number>

    const first = prog.run(1)
    const second = prog.run(1)

    expect(first).toStrictEqual([21, 20])
    expect(second).toStrictEqual(first)
  })
})
