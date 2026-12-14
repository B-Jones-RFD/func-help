// Node only (the browser projects skip *.node.test.ts): listens for
// unhandled rejections through process, which browsers don't have.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { AsyncIO } from '../src/index.js'

const delay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

describe('AsyncIO concurrent rejections', () => {
  const unhandled = vi.fn()

  beforeEach(() => {
    unhandled.mockClear()
    process.on('unhandledRejection', unhandled)
  })

  afterEach(() => {
    process.off('unhandledRejection', unhandled)
  })

  it('leaves no unhandled rejection when two tasks reject', async () => {
    const first = new Error('10 ms')
    const second = new Error('20 ms')
    const io = AsyncIO.concurrently([
      AsyncIO.from<number>(async () => {
        await delay(10)
        throw first
      }),
      AsyncIO.from<number>(async () => {
        await delay(20)
        throw second
      }),
    ])
    await expect(io.run()).rejects.toBe(first)
    await delay(50)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('leaves no unhandled rejection when f throws while another task rejects later', async () => {
    const thrown = new Error('f threw')
    const later = new Error('rejects later')
    const io = AsyncIO.mapConcurrently([0, 1], (n): AsyncIO<number> => {
      if (n === 1) throw thrown
      return AsyncIO.from(async () => {
        await delay(20)
        throw later
      })
    })
    await expect(io.run()).rejects.toBe(thrown)
    await delay(50)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('leaves no unhandled rejection when a run nested 300 levels deep rejects', async () => {
    const first = new Error('innermost')
    const later = new Error('sibling, 20 ms')
    const page = (k: number): AsyncIO<number> =>
      k === 0
        ? AsyncIO.from<number>(() => Promise.reject(first))
        : AsyncIO.mapConcurrently([k], () => page(k - 1)).map(([x]) => x + 1)
    const io = AsyncIO.mapConcurrently([0, 1], (n) =>
      n === 0
        ? page(300)
        : AsyncIO.from<number>(async () => {
            await delay(20)
            throw later
          })
    )
    await expect(io.run()).rejects.toBe(first)
    await delay(50)
    expect(unhandled).not.toHaveBeenCalled()
  })
})

describe('AsyncIO.failed never run', () => {
  const unhandled = vi.fn()

  beforeEach(() => {
    unhandled.mockClear()
    process.on('unhandledRejection', unhandled)
  })

  afterEach(() => {
    process.off('unhandledRejection', unhandled)
  })

  it('leaves no unhandled rejection when built but never run', async () => {
    AsyncIO.failed(new Error('never run'))
    await delay(10)
    expect(unhandled).not.toHaveBeenCalled()
  })
})
