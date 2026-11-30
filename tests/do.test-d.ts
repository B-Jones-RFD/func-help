import { describe, it, expectTypeOf } from 'vitest'
import { Do, IO } from '../src/index.js'
import type { Monad } from '../src/index.js'
import { Box, IterableBox } from './test-utils.js'

/** A monad written against 0.5: `flatMap` where `Monad<T>` now has `bind`. */
class LegacyBox<T> {
  constructor(readonly value: T) {}

  static of<T>(value: T): LegacyBox<T> {
    return new LegacyBox(value)
  }

  map<U>(f: (t: T) => U): LegacyBox<U> {
    return new LegacyBox(f(this.value))
  }

  flatMap<U>(f: (t: T) => LegacyBox<U>): LegacyBox<U> {
    return f(this.value)
  }
}

describe('Do.run', () => {
  it('types the block as a Monad of the generator return type', () => {
    expectTypeOf(
      Do.run(IO.of, function* () {
        return 1
      })
    ).toEqualTypeOf<Monad<number>>()
  })

  it('accepts a caller-defined monad with map and bind', () => {
    expectTypeOf(
      Do.run(Box.of, function* () {
        const n: number = yield Box.of(1)
        return n + 1
      })
    ).toEqualTypeOf<Monad<number>>()
  })

  it('rejects a monad with flatMap in place of bind', () => {
    Do.run(
      // @ts-expect-error Monad<T> needs bind; flatMap was renamed in 0.6.0
      LegacyBox.of,
      function* () {
        return 1
      }
    )
  })
})

describe('Do.with', () => {
  it('returns a generic runner over the given monad', () => {
    const DoIO = Do.with(IO.of)

    expectTypeOf(DoIO).toEqualTypeOf<
      <A>(gen: () => Generator<Monad<any>, A, any>) => Monad<A>
    >()
  })

  it('types each block as a Monad of its generator return type', () => {
    const DoIO = Do.with(IO.of)

    expectTypeOf(
      DoIO(function* () {
        return 'a'
      })
    ).toEqualTypeOf<Monad<string>>()
    expectTypeOf(
      DoIO(function* () {
        const n: number = yield IO.of(1)
        return n > 0
      })
    ).toEqualTypeOf<Monad<boolean>>()
  })
})

describe('Do with yield*', () => {
  it('types a yield* binding in Do.run', () => {
    Do.run(IO.of, function* () {
      const a = yield* IO.of(1)
      expectTypeOf(a).toEqualTypeOf<number>()
      return a
    })
  })

  it('types a yield* binding in a Do.with runner', () => {
    Do.with(IO.of)(function* () {
      const s = yield* IO.of('a')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })

  it("types a yield* binding on a caller's iterable monad", () => {
    Do.run(IterableBox.of, function* () {
      const s = yield* IterableBox.of('a')
      expectTypeOf(s).toEqualTypeOf<string>()
      return s
    })
  })
})
