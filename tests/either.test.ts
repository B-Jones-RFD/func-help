import { describe, it, expect } from 'vitest'
import { Either } from '../src/index.js'

describe('Either.tryCatch', () => {
  it('should return a Right holding the value the effect returns', () => {
    const result = Either.tryCatch(() => 1)
    expect(result.isRight()).toBe(true)
    expect(result.getOrElse(() => 0)).toBe(1)
  })

  it('should return a Left holding the thrown value without onError', () => {
    const thrown = new Error('boom')
    const result = Either.tryCatch(() => {
      throw thrown
    })
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => undefined)).toBe(thrown)
  })

  it('should return a Left holding what onError returns', () => {
    const result = Either.tryCatch(
      () => {
        throw new Error('boom')
      },
      (e) => `caught: ${(e as Error).message}`
    )
    expect(result.isLeft()).toBe(true)
    expect(result.swap().getOrElse(() => '')).toBe('caught: boom')
  })
})
