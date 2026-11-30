import { it } from 'vitest'
import fc from 'fast-check'
import type { Monad } from '../src/index.js'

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
