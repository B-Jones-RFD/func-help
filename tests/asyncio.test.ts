import { describe, it, expect, vi } from 'vitest'
import { AsyncIO } from '../src/index.js'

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
