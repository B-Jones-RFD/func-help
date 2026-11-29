import type { Monad } from '../types.js'

/**
 * Either Monad
 *
 * Either<L, R> represents a value that is either a Left<L> (typically an error)
 * or a Right<R> (a successful computation).
 *
 * Either<L, R> ≅ Left<L> | Right<R>
 *
 * Only the Right branch is considered for `map`/`flatMap` sequencing; the Left branch short‑circuits the chain.
 *
 * A throw in a caller-supplied function propagates synchronously from the call that ran it and is not captured as a Left; only `tryCatch` captures throws, and only from `effect`.
 *
 * @typeParam L usually the error type
 * @typeParam R usually the success value typ e
 *
 * @example
 * type Err = string;
 *
 * const parseNumber = (s: string): Either<Err, number> => {
 *   const n = parseFloat(s);
 *   return isNaN(n) ? Either.left(`'${s}' is not a number`) : Either.right(n);
 * };
 *
 * const reciprocal = (n: number): Either<Err, number> => {
 *   return n === 0 ? Either.left('division by zero') : Either.right(1 / n);
 * };
 *
 * const program = parseNumber('10').flatMap(reciprocal);
 *
 * const result = program.fold(
 *   (err) => `Error: ${err}`,
 *   (value) => `Reciprocal is ${value}`
 * );
 * // result === 'Reciprocal is 0.1'
 */
export class Either<L, R> implements Monad<R> {
  private constructor(
    private readonly tag: 'left' | 'right',
    private readonly value: L | R
  ) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /** Construct left */
  static left<L, R = never>(value: L): Either<L, R> {
    return new Either<L, R>('left', value)
  }

  /** Construct right */
  static right<R, L = never>(value: R): Either<L, R> {
    return new Either<L, R>('right', value)
  }

  /** Pure */
  static of<R>(value: R): Either<never, R> {
    return Either.right(value)
  }

  /**
   * Convert a nullable/undefinable value into an Either, using the provided
   * `onNull` thunk to create a Left value when the input is null or undefined.
   * If `onNull` throws, the error propagates from this call.
   */
  static fromNullable<L, R>(
    value: R | null | undefined,
    onNull: () => L
  ): Either<L, R> {
    return value == null ? Either.left(onNull()) : Either.right(value as R)
  }

  /**
   * Run `effect`, returning its result as a Right, or what it throws as a Left.
   * Without `onError` the Left is the thrown value, typed `unknown`.
   * Only a throw from `effect` is captured; if `onError` throws, the error
   * propagates from this call.
   */
  static tryCatch<R>(effect: () => R): Either<unknown, R>
  static tryCatch<R, E>(
    effect: () => R,
    onError: (e: unknown) => E
  ): Either<E, R>
  static tryCatch<R, E>(
    effect: () => R,
    onError?: (e: unknown) => E
  ): Either<E | unknown, R> {
    try {
      return Either.right(effect())
    } catch (e) {
      return Either.left(onError ? onError(e) : e)
    }
  }

  /* -----------------------------------------------------------------------
   * Inspectors
   * -------------------------------------------------------------------- */

  isLeft(): this is Either<L, never> {
    return this.tag === 'left'
  }

  isRight(): this is Either<never, R> {
    return this.tag === 'right'
  }

  /* -----------------------------------------------------------------------
   * Functor / Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Map the right value.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left (use `tryCatch` for that).
   * @typeParam B New right type
   */
  map<B>(f: (r: R) => B): Either<L, B> {
    return this.isRight()
      ? Either.right(f(this.value as R))
      : (this as unknown as Either<L, B>)
  }

  /**
   * Monad bind / flatMap / chain.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left (use `tryCatch` for that).
   * @typeParam B New right type
   */
  flatMap<B>(f: (r: R) => Either<L, B>): Either<L, B> {
    return this.isRight()
      ? f(this.value as R)
      : (this as unknown as Either<L, B>)
  }

  /**
   * Alias of {@link flatMap}. If `f` throws, the error propagates from this
   * call; it is not captured as a Left.
   */
  bind = this.flatMap

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Fold the Either into a single value.
   * If `onLeft` or `onRight` throws, the error propagates from this call.
   * @param onLeft function to execute when left type
   * @param onRight function to execute when right type
   */
  fold<B>(onLeft: (l: L) => B, onRight: (r: R) => B): B {
    return this.isRight() ? onRight(this.value as R) : onLeft(this.value as L)
  }

  /**
   * Extract the Right value or provide a default derived from the Left.
   * If `fallback` throws, the error propagates from this call.
   * @param fallback function to execute when left type
   */
  getOrElse(fallback: (l: L) => R): R {
    return this.isRight() ? (this.value as R) : fallback(this.value as L)
  }

  /** Swap Left and Right branches. */
  swap(): Either<R, L> {
    return this.isRight()
      ? Either.left(this.value as R)
      : Either.right(this.value as L)
  }

  /* Pattern matching. If a handler throws, the error propagates from this call. */
  match<T extends { left: (l: L) => any; right: (r: R) => any }>(
    handlers: T
  ): ReturnType<T['left']> | ReturnType<T['right']> {
    return this.isRight()
      ? handlers.right(this.value as R)
      : handlers.left(this.value as L)
  }
}
