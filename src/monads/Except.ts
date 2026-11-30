/**
 * The `Except` monad: a computation that either failed with an `Error` or
 * succeeded with a value, for callers who want throw-free error handling
 * without choosing an error type.
 *
 * @module
 */

import type { Monad } from '../types.js'
import { Do } from '../utils/Do.js'

/**
 * A value that is either failed, holding an `Error`, or ok, holding an `A`.
 *
 * `map` and `bind` run only on an ok value, so the first failure
 * short-circuits the rest of the chain.
 *
 * Haskell's `Except e a` takes any error type; this `Except<A>` fixes the
 * error to `Error`, so every failure carries a message and a stack.
 *
 * A throw in a caller-supplied function propagates synchronously from the call that ran it and is not captured as a failure; only `tryCatch` captures throws, and only from `effect`.
 *
 * @typeParam A - The ok value type.
 * @category Except
 * @example
 * import { Except } from '@b-jones-rfd/func-help'
 *
 * const parseNumber = (s: string): Except<number> => {
 *   const n = parseFloat(s)
 *   return isNaN(n)
 *     ? Except.failed(new Error(`'${s}' is not a number`))
 *     : Except.ok(n)
 * }
 *
 * const reciprocal = (n: number): Except<number> =>
 *   n === 0 ? Except.failed(new Error('division by zero')) : Except.ok(1 / n)
 *
 * const result = parseNumber('10')
 *   .bind(reciprocal)
 *   .fold(
 *     (err) => `Error: ${err.message}`,
 *     (value) => `Reciprocal is ${value}`
 *   )
 * // result === 'Reciprocal is 0.1'
 */
export class Except<A> implements Monad<A> {
  private constructor(
    private readonly tag: 'ok' | 'failed',
    private readonly value: Error | A
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /**
   * Create a failed `Except` holding `error`.
   *
   * Stands in for Haskell's `throwError`; the name pairs with `ok`.
   * `A` defaults to `never` so the result is assignable to any `Except<A>`.
   *
   * @typeParam A - The ok value type the result is used as.
   * @param error - The error the computation failed with.
   * @returns A failed `Except` holding `error`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const r: Except<number> = Except.failed(new Error('missing'))
   */
  static failed<A = never>(error: Error): Except<A> {
    return new Except<A>('failed', error)
  }

  /**
   * Create an ok `Except` holding `value`.
   *
   * Stands in for Haskell's `return`; the name pairs with `failed`.
   *
   * @typeParam A - The ok value type.
   * @param value - The successful value.
   * @returns An ok `Except` holding `value`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const r: Except<number> = Except.ok(3)
   */
  static ok<A>(value: A): Except<A> {
    return new Except<A>('ok', value)
  }

  /**
   * Lift a value into an ok `Except`; the `Monad` interface's name for `ok`.
   *
   * @typeParam A - The ok value type.
   * @param value - The successful value.
   * @returns An ok `Except` holding `value`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const r: Except<number> = Except.of(3)
   */
  static of<A>(value: A): Except<A> {
    return Except.ok(value)
  }

  /**
   * Turn a possibly absent value into an `Except`, failing with the error
   * from `onNull` when the value is `null` or `undefined`.
   *
   * `onNull` is a thunk so the error, and its stack trace, is built only when
   * the value is absent.
   * If `onNull` throws, the error propagates from this call.
   *
   * @typeParam A - The value type when present.
   * @param value - The value that may be `null` or `undefined`.
   * @param onNull - Builds the error for an absent value.
   * @returns Ok holding `value`, or failed holding the error from `onNull`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const ports = new Map<string, number>([['http', 80]])
   * const port = Except.fromNullable(
   *   ports.get('https'),
   *   () => new Error('no https port')
   * )
   * // port.isError() === true
   */
  static fromNullable<A>(
    value: A | null | undefined,
    onNull: () => Error
  ): Except<A> {
    return value == null ? Except.failed(onNull()) : Except.ok(value as A)
  }

  /**
   * Run `effect` and capture a throw from it as a failed `Except`.
   *
   * This is the bridge from throwing code; no other member captures throws.
   * Without `onError`, a thrown value that is not an Error is wrapped in one,
   * with the original kept as its `cause`.
   * Only a throw from `effect` is captured; if `onError` throws, the error
   * propagates from this call.
   *
   * @typeParam A - The value type `effect` returns.
   * @param effect - The code that may throw.
   * @param onError - Optional; turns the thrown value into the failure's
   *   `Error`.
   * @returns Ok holding the result of `effect`, or failed holding the error.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const text = '{"port": 80}'
   * const config = Except.tryCatch(
   *   () => JSON.parse(text) as unknown,
   *   (e) => new Error('invalid config', { cause: e })
   * )
   */
  static tryCatch<A>(
    effect: () => A,
    onError?: (e: unknown) => Error
  ): Except<A> {
    try {
      return Except.ok(effect())
    } catch (e) {
      // A thrown value need not be an Error; wrap it so the failure branch
      // always holds one, and keep the original as the cause.
      return Except.failed(
        onError
          ? onError(e)
          : e instanceof Error
            ? e
            : new Error(String(e), { cause: e })
      )
    }
  }

  /* -----------------------------------------------------------------------
   * Inspectors
   * -------------------------------------------------------------------- */

  /**
   * Report whether this `Except` failed.
   *
   * It does not narrow the type; use `fold` or `match` to reach the error.
   *
   * @returns `true` if this `Except` is failed.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.failed(new Error('bad')).isError() // true
   */
  isError(): boolean {
    return this.tag === 'failed'
  }

  /**
   * Report whether this `Except` is ok.
   *
   * It does not narrow the type; use `fold` or `match` to reach the value.
   *
   * @returns `true` if this `Except` is ok.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.ok(3).isOk() // true
   */
  isOk(): boolean {
    return this.tag === 'ok'
  }

  /* -----------------------------------------------------------------------
   * Functor / Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to the ok value; a failure passes through unchanged.
   *
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure (use `tryCatch` for that).
   *
   * @typeParam B - The new ok value type.
   * @param f - The function to apply to the ok value.
   * @returns Ok holding `f(value)`, or this failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.ok(3).map((n) => n * 2) // ok 6
   */
  map<B>(f: (a: A) => B): Except<B> {
    return this.tag === 'failed'
      ? (this as unknown as Except<B>)
      : Except.ok(f(this.value as A))
  }

  /**
   * Chain a step that may itself fail; the first failure short-circuits.
   *
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure (use `tryCatch` for that).
   *
   * This is Haskell's `>>=`.
   *
   * @typeParam B - The new ok value type.
   * @param f - The next step, given the ok value.
   * @returns The `Except` that `f` returns, or this failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const half = (n: number): Except<number> =>
   *   n % 2 === 0 ? Except.ok(n / 2) : Except.failed(new Error('odd'))
   * Except.ok(4).bind(half) // ok 2
   * Except.ok(3).bind(half) // failed: odd
   */
  bind<B>(f: (a: A) => Except<B>): Except<B> {
    return this.tag === 'failed'
      ? (this as unknown as Except<B>)
      : f(this.value as A)
  }

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Collapse the `Except` into one value by handling both cases.
   *
   * Plays the part of Haskell's `either`, with the failure handler first.
   * If `onError` or `onSuccess` throws, the error propagates from this call.
   *
   * @typeParam B - The type both handlers return.
   * @param onError - Called with the error when failed.
   * @param onSuccess - Called with the value when ok.
   * @returns What the handler for this case returns.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const label = Except.ok(3).fold(
   *   (e) => `failed: ${e.message}`,
   *   (n) => `got ${n}`
   * )
   * // label === 'got 3'
   */
  fold<B>(onError: (e: Error) => B, onSuccess: (a: A) => B): B {
    return this.tag === 'failed'
      ? onError(this.value as Error)
      : onSuccess(this.value as A)
  }

  /**
   * Pattern-match on the result, calling `failed` with the error or `ok` with
   * the value.
   *
   * Haskell has no counterpart; it is `fold` with named handlers in a
   * `{ failed, ok }` object, so the call site cannot swap them by position.
   * If a handler throws, the error propagates from this call.
   *
   * @typeParam B - The type both handlers return.
   * @param handlers - `failed` runs with the error, `ok` with the value.
   * @returns What the handler for this case returns.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const label = Except.failed<number>(new Error('bad')).match({
   *   failed: (e) => `failed: ${e.message}`,
   *   ok: (n) => `got ${n}`,
   * })
   * // label === 'failed: bad'
   */
  match<B>(handlers: { failed: (e: Error) => B; ok: (a: A) => B }): B {
    return this.tag === 'failed'
      ? handlers.failed(this.value as Error)
      : handlers.ok(this.value as A)
  }

  /**
   * Extract the ok value, or compute a default from the error when failed.
   *
   * The fallback receives the error so the default can depend on why the
   * computation failed.
   * If `fallback` throws, the error propagates from this call.
   *
   * @param fallback - Builds the value to return from the error.
   * @returns The ok value, or what `fallback` returns.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const n = Except.failed<number>(new Error('bad')).getOrElse(() => 0)
   * // n === 0
   */
  getOrElse(fallback: (e: Error) => A): A {
    return this.tag === 'failed'
      ? fallback(this.value as Error)
      : (this.value as A)
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Run a `do` block over Except: Haskell's `do` notation, with `x <- m`
   * written `const x = yield* m`.
   *
   * Each `yield* m` binds the ok value of `m`, typed with no annotation. The
   * first failure stops the block there, and the result is that failure. The
   * block runs at once, so a throw in it propagates from this call; it is not
   * captured as a failure. A plain `yield` (without `*`) binds `unknown`; use
   * `yield*`.
   *
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s Excepts and returns
   *   the result.
   * @returns An ok `Except` holding what the block returns, or the first
   *   failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const parse = (s: string): Except<number> =>
   *   Number.isNaN(Number(s))
   *     ? Except.failed(new Error(`'${s}' is not a number`))
   *     : Except.ok(Number(s))
   *
   * const sum = Except.do(function* () {
   *   const a = yield* parse('1') // number
   *   const b = yield* parse('2') // number
   *   return a + b
   * }) // Except<number>, ok 3
   */
  static do<A>(block: () => Generator<Except<unknown>, A, unknown>): Except<A> {
    return Do.run(Except.of, block) as Except<A>
  }

  /**
   * Let `yield*` bind this Except inside a `do` block: yields this Except and
   * returns the ok value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...except]` is a one-element
   * array holding this Except itself.
   *
   * @returns A generator that yields this Except once.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.do(function* () {
   *   const n = yield* Except.ok(2) // calls this method
   *   return n * 2
   * }) // ok 4
   */
  *[Symbol.iterator](): Generator<this, A, unknown> {
    return (yield this) as A
  }
}
