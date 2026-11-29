import type { Monad } from '../types.js'

/**
 * Except Monad
 *
 * Except<A> is an implementation of the Either monad representing success or failure.
 * The base Error type is used for failure.
 *
 * Except<A> ≅  Error | Success<A>
 *
 * Only a success is considered for `map`/`flatMap` sequencing; errors short‑circuits the chain.
 *
 * A throw in a caller-supplied function propagates synchronously from the call that ran it and is not captured as a failure; only `tryCatch` captures throws, and only from `effect`.
 *
 * @typeParam A success value type
 *
 * @example
 * const parseNumber = (s: string): Except<number> => {
 *   const n = parseFloat(s);
 *   return isNaN(n) ? Except.failed(new Error(`'${s}' is not a number`)) : Except.ok(n);
 * };
 *
 * const reciprocal = (n: number): Except<number> => {
 *   return n === 0 ? Except.failed(new Error('division by zero')) : Except.ok(1 / n);
 * };
 *
 * const program = parseNumber('10').flatMap(reciprocal);
 *
 * const result = program.fold(
 *   (err) => `Error: ${err.message}`,
 *   (value) => `Reciprocal is ${value}`
 * );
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

  /** Construct failed */
  static failed<A = never>(error: Error): Except<A> {
    return new Except<A>('failed', error)
  }

  /** Construct ok */
  static ok<A>(value: A): Except<A> {
    return new Except<A>('ok', value)
  }

  /** Pure */
  static of<A>(value: A): Except<A> {
    return Except.ok(value)
  }

  /**
   * Convert a nullable/undefinable value into an Except, using the provided
   * `onNull` thunk to create a Left value when the input is null or undefined.
   * If `onNull` throws, the error propagates from this call.
   */
  static fromNullable<A>(
    value: A | null | undefined,
    onNull: () => Error
  ): Except<A> {
    return value == null ? Except.failed(onNull()) : Except.ok(value as A)
  }

  /**
   * Attempt to run a effect; capture thrown errors as Except<A>.
   * Without `onError`, a thrown value that is not an Error is wrapped in one,
   * with the original kept as its `cause`.
   * Only a throw from `effect` is captured; if `onError` throws, the error
   * propagates from this call.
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

  isError(): boolean {
    return this.tag === 'failed'
  }

  isOk(): boolean {
    return this.tag === 'ok'
  }

  /* -----------------------------------------------------------------------
   * Functor / Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Map the success value.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure (use `tryCatch` for that).
   * @typeParam B New success type
   */
  map<B>(f: (a: A) => B): Except<B> {
    return this.tag === 'failed'
      ? (this as unknown as Except<B>)
      : Except.ok(f(this.value as A))
  }

  /**
   * Monad bind / flatMap / chain.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure (use `tryCatch` for that).
   * @typeParam B New success type
   */
  flatMap<B>(f: (a: A) => Except<B>): Except<B> {
    return this.tag === 'failed'
      ? (this as unknown as Except<B>)
      : f(this.value as A)
  }

  /**
   * Alias of {@link flatMap}. If `f` throws, the error propagates from this
   * call; it is not captured as a failure.
   */
  bind = this.flatMap

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Fold the Except into a single value.
   * If `onError` or `onSuccess` throws, the error propagates from this call.
   * @param onError function to execute when Error
   * @param onSuccess function to execute when value
   */
  fold<B>(onError: (e: Error) => B, onSuccess: (a: A) => B): B {
    return this.tag === 'failed'
      ? onError(this.value as Error)
      : onSuccess(this.value as A)
  }

  /**
   * Pattern-match on the result, calling `failed` with the error or `ok` with the value.
   * If a handler throws, the error propagates from this call.
   */
  match<B>(handlers: { failed: (e: Error) => B; ok: (a: A) => B }): B {
    return this.tag === 'failed'
      ? handlers.failed(this.value as Error)
      : handlers.ok(this.value as A)
  }

  /**
   * Extract the Right value or provide a default derived from the Left.
   * If `fallback` throws, the error propagates from this call.
   * @param fallback function to execute when left type
   */
  getOrElse(fallback: (e: Error) => A): A {
    return this.tag === 'failed'
      ? fallback(this.value as Error)
      : (this.value as A)
  }
}
