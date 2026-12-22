import { it } from 'vitest'
import * as fc from 'fast-check'
import type { Monad } from '../src/index.js'

/**
 * Steps in a deep chain or recursive loop: far past the depth at which nesting
 * one call per step overflows the stack, in Node and in browsers.
 */
export const DEPTH = 100_000

/** What the law tests need to know about one monad, specialised to number values. */
export interface MonadLawSubject<M extends Monad<number>> {
  /** The pure constructor. */
  of: (a: number) => M
  /** Arbitrary values of the monad, covering every branch (Left and Right, ok and failed, …). */
  arb: fc.Arbitrary<M>
  /** Observational equality: run or fold both sides and compare. May be async (AsyncIO). */
  equals: (x: M, y: M) => boolean | Promise<boolean>
}

/**
 * Registers the functor and monad law tests for one type, as property tests.
 *
 * `map` and `bind` are called through the `Monad<number>` interface, which
 * types their results as `Monad<number>`. Each class returns its own type, so
 * the results are cast back to `M` here and callers need no casts.
 */
export function itObeysMonadLaws<M extends Monad<number>>(
  s: MonadLawSubject<M>
): void {
  const fn = fc.func<[number], number>(fc.integer())
  const kleisli = fc.func<[number], M>(s.arb)

  it('map identity', () =>
    fc.assert(
      fc.asyncProperty(s.arb, async (m) => s.equals(m.map((a) => a) as M, m))
    ))

  it('map composition', () =>
    fc.assert(
      fc.asyncProperty(s.arb, fn, fn, async (m, f, g) =>
        s.equals(m.map((a) => g(f(a))) as M, m.map(f).map(g) as M)
      )
    ))

  it('bind left identity', () =>
    fc.assert(
      fc.asyncProperty(fc.integer(), kleisli, async (a, k) =>
        s.equals(s.of(a).bind(k) as M, k(a))
      )
    ))

  it('bind right identity', () =>
    fc.assert(
      fc.asyncProperty(s.arb, async (m) => s.equals(m.bind(s.of) as M, m))
    ))

  it('bind associativity', () =>
    fc.assert(
      fc.asyncProperty(s.arb, kleisli, kleisli, async (m, k, h) =>
        s.equals(m.bind(k).bind(h) as M, m.bind((a) => k(a).bind(h)) as M)
      )
    ))
}

/** A monad whose iterator yields itself and returns its value, as `yield*` needs. */
type IterableMonad<M> = Monad<number> & {
  [Symbol.iterator](): Generator<M, number, unknown>
}

/** What the do-notation laws need: the law subject plus the type's `do`. */
export interface DoLawSubject<
  M extends IterableMonad<M>,
> extends MonadLawSubject<M> {
  /** The type's `do`, specialised to blocks over `M` that return a number. */
  do: (block: () => Generator<M, number, unknown>) => M
}

/**
 * Registers property tests that a type's `do` means what Haskell's `do`
 * notation is defined to mean: each block equals the `bind`/`map` chain it
 * desugars to. With the monad laws, this ties `do` to `bind`.
 */
export function itObeysDoLaws<M extends IterableMonad<M>>(
  s: DoLawSubject<M>
): void {
  const fn = fc.func<[number], number>(fc.integer())
  const kleisli = fc.func<[number], M>(s.arb)

  it('do: a block that only binds m is m', () =>
    fc.assert(
      fc.asyncProperty(s.arb, async (m) =>
        s.equals(
          s.do(function* () {
            return yield* m
          }),
          m
        )
      )
    ))

  it('do: binding m, then k of the value, is m.bind(k)', () =>
    fc.assert(
      fc.asyncProperty(s.arb, kleisli, async (m, k) =>
        s.equals(
          s.do(function* () {
            const a = yield* m
            return yield* k(a)
          }),
          m.bind(k) as M
        )
      )
    ))

  it('do: binding m, then returning f of the value, is m.map(f)', () =>
    fc.assert(
      fc.asyncProperty(s.arb, fn, async (m, f) =>
        s.equals(
          s.do(function* () {
            const a = yield* m
            return f(a)
          }),
          m.map(f) as M
        )
      )
    ))
}

/**
 * A monad a caller might write: `map` and `bind` and nothing else, so tests
 * can show `Do` needs only what `Monad<T>` declares.
 */
export class Box<T> {
  constructor(readonly value: T) {}

  static of<T>(value: T): Box<T> {
    return new Box(value)
  }

  map<U>(f: (t: T) => U): Box<U> {
    return new Box(f(this.value))
  }

  bind<U>(f: (t: T) => Box<U>): Box<U> {
    return f(this.value)
  }
}

/**
 * A caller's own monad that also opts in to typed `yield*`, by adding the
 * same `[Symbol.iterator]` the package's types have.
 */
export class IterableBox<T> extends Box<T> {
  static override of<T>(value: T): IterableBox<T> {
    return new IterableBox(value)
  }

  override map<U>(f: (t: T) => U): IterableBox<U> {
    return new IterableBox(f(this.value))
  }

  override bind<U>(f: (t: T) => IterableBox<U>): IterableBox<U> {
    return f(this.value)
  }

  *[Symbol.iterator](): Generator<this, T, unknown> {
    return (yield this) as T
  }
}

/** What `f` throws, so a test can compare it with `toBe`; fails if nothing is thrown. */
export const thrownBy = (f: () => unknown): unknown => {
  try {
    f()
  } catch (e) {
    return e
  }
  throw new Error('expected a throw, but nothing was thrown')
}

/** A promise that resolves after `ms` milliseconds. */
export const delay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
