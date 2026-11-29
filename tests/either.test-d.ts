import { describe, it, expectTypeOf } from 'vitest'
import { Either } from '../src/index.js'

describe('Either.tryCatch', () => {
  it('should type the Left as unknown without onError', () => {
    const result = Either.tryCatch(() => 1)
    expectTypeOf(result).toEqualTypeOf<Either<unknown, number>>()
  })

  it('should type the Left as what onError returns', () => {
    const result = Either.tryCatch(
      () => 1,
      (e) => String(e)
    )
    expectTypeOf(result).toEqualTypeOf<Either<string, number>>()
  })
})
