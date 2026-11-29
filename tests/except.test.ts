import { describe, it, expect } from 'vitest'
import { Except } from '../src/index.js'

describe('Except branch', () => {
  it('treats an Error passed to ok as a success', () => {
    const error = new Error('x')
    const result = Except.ok(error)

    expect(result.isOk()).toBe(true)
    expect(result.isError()).toBe(false)
    expect(result.map((e) => e.message).getOrElse(() => 'failed')).toBe('x')
  })

  it('wraps a thrown non-Error in an Error that keeps it as the cause', () => {
    const result = Except.tryCatch<number>(() => {
      throw 'boom'
    })

    expect(result.isError()).toBe(true)
    expect(result.isOk()).toBe(false)
    const error = result.fold(
      (e) => e,
      () => undefined
    )
    expect(error).toBeInstanceOf(Error)
    expect(error?.cause).toBe('boom')
  })

  it('keeps a thrown Error as it is', () => {
    const thrown = new Error('bad')
    const result = Except.tryCatch<number>(() => {
      throw thrown
    })

    expect(
      result.fold(
        (e) => e,
        () => undefined
      )
    ).toBe(thrown)
  })

  it('treats an Error from outside Error.prototype as a failure', () => {
    const foreign = Object.create(null) as { message: string }
    foreign.message = 'from another realm'
    const result = Except.failed<number>(foreign as unknown as Error)

    expect(result.isError()).toBe(true)
    expect(result.isOk()).toBe(false)
    expect(
      result.fold(
        (e) => e.message,
        () => 'ok'
      )
    ).toBe('from another realm')
  })
})

describe('Except.match', () => {
  it('calls failed with the error for a failure', () => {
    const error = new Error('bad')
    const result = Except.failed<number>(error).match({
      failed: (e) => e,
      ok: () => undefined,
    })

    expect(result).toBe(error)
  })

  it('calls ok with the value for a success', () => {
    const result = Except.ok(2).match({
      failed: () => 0,
      ok: (n) => n * 10,
    })

    expect(result).toBe(20)
  })
})
