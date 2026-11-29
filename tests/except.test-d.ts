import { describe, it, expectTypeOf } from 'vitest'
import { Except } from '../src/index.js'

describe('Except.match', () => {
  it('should infer the result type from the handlers', () => {
    const result = Except.ok(1).match({
      failed: (e) => e.message,
      ok: (n) => String(n),
    })
    expectTypeOf(result).toEqualTypeOf<string>()
  })

  it('should pass the error to failed and the value to ok', () => {
    Except.ok(1).match({
      failed: (e) => {
        expectTypeOf(e).toEqualTypeOf<Error>()
        return 0
      },
      ok: (n) => {
        expectTypeOf(n).toEqualTypeOf<number>()
        return n
      },
    })
  })

  it('should reject positional handlers', () => {
    Except.ok(1).match(
      (e: Error) => e.message,
      // @ts-expect-error match takes one handlers object, not two functions
      (n: number) => String(n)
    )
  })
})
