import { vi, describe, it, expect } from 'vitest'
import { AsyncIO, Do, Either, Except, IO, State } from '../src/index.js'
import { Box, IterableBox } from './test-utils.js'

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

  it('throws a generator error from run, not from the Do call', () => {
    const error = new Error('boom')

    const prog = DoIO(function* () {
      yield IO.of(1)
      throw error
    }) as IO<never>

    expect(() => prog.run()).toThrow(error)
  })
})

describe('Do with AsyncIO', () => {
  const DoAsyncIO = Do.with(AsyncIO.of)

  it('awaits each step and resolves to the result', async () => {
    const prog = DoAsyncIO(function* () {
      const a: number = yield AsyncIO.of(1)
      const b: number = yield AsyncIO.from(() => Promise.resolve(2))
      return a + b
    }) as AsyncIO<number>

    await expect(prog.run()).resolves.toStrictEqual(3)
  })

  it('does not enter the generator before run', async () => {
    const beforeFirstYield = vi.fn()

    const prog = DoAsyncIO(function* () {
      beforeFirstYield()
      const a: number = yield AsyncIO.of(1)
      return a
    }) as AsyncIO<number>

    expect(beforeFirstYield).toHaveBeenCalledTimes(0)
    await expect(prog.run()).resolves.toStrictEqual(1)
    expect(beforeFirstYield).toHaveBeenCalledTimes(1)
  })

  it('rejects the run promise with a generator error', async () => {
    const error = new Error('boom')

    const prog = DoAsyncIO(function* () {
      yield AsyncIO.of(1)
      throw error
    }) as AsyncIO<never>

    await expect(prog.run()).rejects.toBe(error)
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

  it('throws a generator error from the Do call', () => {
    const error = new Error('boom')

    expect(() =>
      DoEither(function* () {
        yield Either.right<number, string>(1)
        throw error
      })
    ).toThrow(error)
  })
})

describe('Do with Except', () => {
  const DoExcept = Do.with(Except.of)

  it('short-circuits on a failure and skips the rest of the block', () => {
    const afterFailed = vi.fn()

    const prog = DoExcept(function* () {
      const a: number = yield Except.ok(1)
      yield Except.failed<number>(new Error('boom'))
      afterFailed()
      return a
    }) as Except<number>

    const result = prog.fold(
      (err) => `Error: ${err.message}`,
      (value) => `Value: ${value}`
    )

    expect(result).toStrictEqual('Error: boom')
    expect(afterFailed).toHaveBeenCalledTimes(0)
  })

  it('throws a generator error from the Do call', () => {
    const error = new Error('boom')

    expect(() =>
      DoExcept(function* () {
        yield Except.ok(1)
        throw error
      })
    ).toThrow(error)
  })
})

describe('Do with State', () => {
  const DoState = Do.with(<T>(v: T) => State.of<number, T>(v))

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

describe('Do over a caller-defined monad', () => {
  it('chains through bind, the only chaining method Monad declares', () => {
    const result = Do.run(Box.of, function* () {
      const a: number = yield Box.of(2)
      const b: number = yield Box.of(3)
      return a * b
    }) as Box<number>
    expect(result.value).toBe(6)
  })
})

describe('Do with yield*', () => {
  it('binds a caller-defined iterable monad with yield*', () => {
    const result = Do.run(IterableBox.of, function* () {
      const a = yield* IterableBox.of(2)
      const b = yield* IterableBox.of(3)
      return a * b
    }) as IterableBox<number>
    expect(result.value).toBe(6)
  })

  it('mixes a plain yield and a yield* in one block', () => {
    const prog = Do.with(IO.of)(function* () {
      const a: number = yield IO.of(1)
      const b = yield* IO.of(2)
      return a + b
    }) as IO<number>
    expect(prog.run()).toBe(3)
  })
})
