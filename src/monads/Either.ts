/**
 * Haskell's Either: a value that is a Left (usually an error) or a Right (a
 * result), for callers who want failure as a value rather than a throw.
 *
 * @module
 */

import type { Monad, Unit } from '../types.js'
import type { Eithers, LeftOf, RightOf } from '../utils/typeOf.js'

/**
 * A value that is either a Left<L> (typically an error) or a Right<R> (a
 * successful computation).
 *
 * Either<L, R> ≅ Left<L> | Right<R>
 *
 * Only the Right branch is considered for `map`/`bind` sequencing; the Left
 * branch short‑circuits the chain.
 *
 * A throw in a caller-supplied function propagates synchronously from the call
 * that ran it and is not captured as a Left; only `tryCatch` captures throws,
 * and only from `effect`.
 *
 * @typeParam L - Usually the error type.
 * @typeParam R - Usually the success value type.
 * @category Either
 * @example
 * import { Either } from '@b-jones-rfd/func-help'
 *
 * type Err = string
 *
 * const parseNumber = (s: string): Either<Err, number> => {
 *   const n = parseFloat(s)
 *   return isNaN(n) ? Either.left(`'${s}' is not a number`) : Either.right(n)
 * }
 *
 * const reciprocal = (n: number): Either<Err, number> => {
 *   return n === 0 ? Either.left('division by zero') : Either.right(1 / n)
 * }
 *
 * const program = parseNumber('10').bind(reciprocal)
 *
 * const result = program.fold(
 *   (err) => `Error: ${err}`,
 *   (value) => `Reciprocal is ${value}`
 * )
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

  /**
   * Wrap a value as a Left, Haskell's `Left`.
   *
   * `R` defaults to `never`, so name it when the Left must sit beside Rights
   * of a known type, such as in a variable or array.
   *
   * @typeParam L - The Left type.
   * @typeParam R - The Right type; defaults to `never`.
   * @param value - The Left value, usually an error.
   * @returns A Left holding `value`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const missing = Either.left<string, number>('missing')
   * missing.isLeft() // true
   */
  static left<L, R = never>(value: L): Either<L, R> {
    return new Either<L, R>('left', value)
  }

  /**
   * Wrap a value as a Right, Haskell's `Right`.
   *
   * The type parameters are in the order of `Either<L, R>`. Name both or
   * neither, as in `Either.right<string, number>(1)`: naming only `L` leaves
   * `R` at `never`, which no value fits.
   *
   * @typeParam L - The Left type; defaults to `never`.
   * @typeParam R - The Right type; defaults to `never`.
   * @param value - The Right value.
   * @returns A Right holding `value`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const port = Either.right<string, number>(8080)
   * port.getOrElse(() => 80) // 8080
   */
  static right<L = never, R = never>(value: R): Either<L, R> {
    return new Either<L, R>('right', value)
  }

  /**
   * Lift a value into a Right with no Left type.
   *
   * This is Haskell's `pure` (equivalently `Right`); the Left type is fixed at
   * `never`, so use `Either.right` when the chain needs a Left type.
   *
   * @typeParam R - The Right type.
   * @param value - The Right value.
   * @returns A Right holding `value`, typed `Either<never, R>`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.of(2).map((n) => n * 2) // Right(4)
   */
  static of<R>(value: R): Either<never, R> {
    return Either.right(value)
  }

  /**
   * Convert a nullable/undefinable value into an Either, using the provided
   * `onNull` thunk to create a Left value when the input is null or undefined.
   * If `onNull` throws, the error propagates from this call.
   *
   * `onNull` is a thunk so the Left is only built when it is needed.
   *
   * Haskell's base has no counterpart. The nearest is `maybeToRight` (the
   * `either` package), which takes a `Maybe`.
   *
   * @typeParam L - The Left type `onNull` returns.
   * @typeParam R - The non-null value type.
   * @param value - The value that may be `null` or `undefined`.
   * @param onNull - Builds the Left when `value` is `null` or `undefined`.
   * @returns A Right holding `value`, or a Left holding `onNull()`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const ports = new Map<string, number>([['api', 8080]])
   * Either.fromNullable(ports.get('api'), () => 'no api port') // Right(8080)
   * Either.fromNullable(ports.get('db'), () => 'no db port') // Left(...)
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
   *
   * Haskell has no counterpart: it is the bridge from code that throws into
   * Either. Only a throw from `effect` is captured.
   *
   * @typeParam R - The type `effect` returns.
   * @param effect - The code that may throw.
   * @returns A Right holding the result, or a Left holding the thrown value.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const parsed = Either.tryCatch((): unknown => JSON.parse('{'))
   * parsed.isLeft() // true; the Left is the SyntaxError, typed unknown
   */
  static tryCatch<R>(effect: () => R): Either<unknown, R>
  /**
   * Run `effect`, returning its result as a Right, or what it throws mapped
   * through `onError` as a Left.
   *
   * Haskell has no counterpart: it is the bridge from code that throws into
   * Either, and `onError` gives the Left a type in place of `unknown`.
   * Only a throw from `effect` is captured; if `onError` throws, the error
   * propagates from this call.
   *
   * @typeParam L - The Left type `onError` returns.
   * @typeParam R - The type `effect` returns.
   * @param effect - The code that may throw.
   * @param onError - Maps the thrown value to the Left.
   * @returns A Right holding the result, or a Left holding `onError(thrown)`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const parsed = Either.tryCatch(
   *   (): unknown => JSON.parse('{'),
   *   (e) => (e instanceof Error ? e.message : String(e))
   * )
   * parsed.fold(
   *   (message) => `Invalid JSON: ${message}`,
   *   () => 'ok'
   * )
   */
  static tryCatch<L, R>(
    effect: () => R,
    onError: (e: unknown) => L
  ): Either<L, R>
  static tryCatch<L, R>(
    effect: () => R,
    onError?: (e: unknown) => L
  ): Either<L | unknown, R> {
    try {
      return Either.right(effect())
    } catch (e) {
      return Either.left(onError ? onError(e) : e)
    }
  }

  /* -----------------------------------------------------------------------
   * Inspectors
   * -------------------------------------------------------------------- */

  /**
   * Test whether this is a Left.
   *
   * This is Haskell's `isLeft` (Data.Either).
   *
   * It is a type guard, so the Right type narrows to `never` in the true
   * branch.
   *
   * @returns `true` if this is a Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.left('boom').isLeft() // true
   * Either.of(1).isLeft() // false
   */
  isLeft(): this is Either<L, never> {
    return this.tag === 'left'
  }

  /**
   * Test whether this is a Right.
   *
   * This is Haskell's `isRight` (Data.Either).
   *
   * It is a type guard, so the Left type narrows to `never` in the true
   * branch.
   *
   * @returns `true` if this is a Right.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.of(1).isRight() // true
   * Either.left('boom').isRight() // false
   */
  isRight(): this is Either<never, R> {
    return this.tag === 'right'
  }

  /* -----------------------------------------------------------------------
   * Functor / Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to the Right value; a Left passes through unchanged.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left (use `tryCatch` for that).
   *
   * This is Haskell's `fmap`, named `map` after `Array.prototype.map`.
   *
   * @typeParam B - The new Right type.
   * @param f - The function to apply to the Right value.
   * @returns A Right holding `f(value)`, or this Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.right<string, number>(3).map((n) => n * 2) // Right(6)
   * Either.left<string, number>('bad').map((n) => n * 2) // Left('bad')
   */
  map<B>(f: (r: R) => B): Either<L, B> {
    return this.isRight()
      ? Either.right(f(this.value as R))
      : (this as unknown as Either<L, B>)
  }

  /**
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * A Left is returned as it is, the same instance. It calls no caller
   * code, so it never throws.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns A Right holding `value`, or this Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * type Change = { id: number }
   * const change: Change = { id: 1 }
   * const applied = Either.right<string, string>('saved')
   * // Right({ id: 1 }), typed Either<string, Change | undefined>
   * applied.as<Change | undefined>(change)
   */
  as<B>(value: B): Either<L, B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * A Left is returned as it is, the same instance. It calls no caller
   * code, so it never throws.
   *
   * @returns A Right holding `undefined`, or this Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.right<string, number>(3).asUnit() // Right(undefined)
   */
  asUnit(): Either<L, Unit> {
    return this.map((): Unit => undefined)
  }

  /**
   * Chain a step that may itself fail; the first Left short-circuits.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left (use `tryCatch` for that).
   *
   * This is Haskell's `>>=`. `f` must return the same Left type, so every step
   * in a chain shares one error type.
   *
   * @typeParam B - The new Right type.
   * @param f - The next step, given the Right value.
   * @returns The Either `f` returns, or this Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const half = (n: number): Either<string, number> =>
   *   n % 2 === 0 ? Either.right(n / 2) : Either.left('odd')
   *
   * Either.right<string, number>(4).bind(half) // Right(2)
   * Either.right<string, number>(3).bind(half) // Left('odd')
   */
  bind<B>(f: (r: R) => Either<L, B>): Either<L, B> {
    return this.isRight()
      ? f(this.value as R)
      : (this as unknown as Either<L, B>)
  }

  /**
   * Flatten an `Either` holding an `Either` into one: an outer Left, or else
   * the inner `Either`, which may itself be a Left.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like
   * `Either.sequence`, because a method can't require its value to be an
   * `Either` itself without a `this` parameter. `Either.join(m)` is the same as
   * `m.bind((inner) => inner)`.
   *
   * Both layers share one Left type; a Left that is a subtype of the outer
   * one is accepted and widened, as `bind` accepts it. It calls no caller
   * code, so it never throws.
   *
   * @typeParam L - The Left type of both layers.
   * @typeParam A - The inner Right type.
   * @param nested - The nested `Either`.
   * @returns The outer Left, or the inner `Either`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const inner = Either.right<string, number>(1)
   * const nested = Either.right<string, Either<string, number>>(inner)
   * Either.join(nested) // Right(1)
   */
  static join<L, A>(nested: Either<L, Either<L, A>>): Either<L, A> {
    return nested.bind((inner) => inner)
  }

  /**
   * Run a side effect with the Right value, keeping this Either as it is; a
   * Left passes through without calling `f`.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left.
   *
   * Haskell has no counterpart; the name matches `IO#tap` and `AsyncIO#tap`.
   *
   * @param f - The side effect, given the Right value; its return is ignored.
   * @returns This Either.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const seen: number[] = []
   * Either.right<string, number>(7).tap((n) => {
   *   seen.push(n)
   * }) // Right(7), and seen is [7]
   */
  tap(f: (r: R) => void): Either<L, R> {
    if (this.isRight()) f(this.value as R)
    return this
  }

  /* -----------------------------------------------------------------------
   * Failure side
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to the Left value; a Right passes through unchanged.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left.
   *
   * This is Haskell's `first` (Data.Bifunctor), renamed because `first` doesn't
   * say which side it maps.
   *
   * @typeParam L2 - The new Left type.
   * @param f - The function to apply to the Left value.
   * @returns A Left holding `f(value)`, or this Right.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.left<string, number>('bad port').mapLeft((m) => new Error(m))
   * // Left(Error('bad port'))
   * Either.right<string, number>(80).mapLeft((m) => new Error(m)) // Right(80)
   */
  mapLeft<L2>(f: (l: L) => L2): Either<L2, R> {
    return this.isLeft()
      ? Either.left(f(this.value as L))
      : (this as unknown as Either<L2, R>)
  }

  /**
   * Map both sides at once: `onLeft` for a Left, `onRight` for a Right. Only
   * the function for this side is called.
   * If the function called throws, the error propagates from this call; it is
   * not captured as a Left.
   *
   * This is Haskell's `bimap` (Data.Bifunctor). `x.bimap(f, g)` is
   * `x.mapLeft(f).map(g)`.
   *
   * @typeParam L2 - The new Left type.
   * @typeParam R2 - The new Right type.
   * @param onLeft - The function to apply to a Left value.
   * @param onRight - The function to apply to a Right value.
   * @returns A Left holding `onLeft(value)`, or a Right holding
   *   `onRight(value)`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const describe = (e: Either<string, number>) =>
   *   e.bimap(
   *     (m) => new Error(m),
   *     (n) => `port ${n}`
   *   )
   *
   * describe(Either.right(80)) // Right('port 80')
   * describe(Either.left('bad port')) // Left(Error('bad port'))
   */
  bimap<L2, R2>(onLeft: (l: L) => L2, onRight: (r: R) => R2): Either<L2, R2> {
    return this.isLeft()
      ? Either.left(onLeft(this.value as L))
      : Either.right(onRight(this.value as R))
  }

  /**
   * Recover from a Left: `handler` gets the Left value and its Either replaces
   * this one. A Right passes through without calling `handler`.
   * If `handler` throws, the error propagates from this call; it is not
   * captured as a Left.
   *
   * This is Haskell's `catchError` (MonadError). The handler may change the
   * Left type, but not the Right type: it returns `Either<L2, R>`.
   *
   * @typeParam L2 - The Left type after recovery.
   * @param handler - Given the Left value, returns the Either to use instead.
   * @returns The Either `handler` returns, or this Right.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const withDefault = (e: Either<string, number>): Either<never, number> =>
   *   e.catchError(() => Either.right(8080))
   *
   * withDefault(Either.left('no port')) // Right(8080)
   * withDefault(Either.right(80)) // Right(80)
   */
  catchError<L2>(handler: (l: L) => Either<L2, R>): Either<L2, R> {
    return this.isLeft()
      ? handler(this.value as L)
      : (this as unknown as Either<L2, R>)
  }

  /* -----------------------------------------------------------------------
   * Many values
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to each item in order and collect the Rights into one array;
   * the first Left stops it, and `f` is not called for the items after.
   * An empty array gives `Right([])`.
   * If `f` throws, the error propagates from this call; it is not captured as a
   * Left.
   *
   * This is Haskell's `traverse` (also `mapM`). Like `Array#map`, `f` also
   * gets the item's index.
   *
   * @typeParam T - The item type.
   * @typeParam L - The Left type `f` returns.
   * @typeParam A - The Right type `f` returns.
   * @param items - The items, in order.
   * @param f - Turns one item into an Either, given the item and its index.
   * @returns A Right holding every Right value in input order, or the first
   *   Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const parsePort = (s: string): Either<string, number> =>
   *   /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`'${s}' is not a port`)
   *
   * Either.traverse(['80', '443'], parsePort) // Right([80, 443])
   * Either.traverse(['80', 'http', 'x'], parsePort) // Left("'http' is not a port")
   */
  static traverse<T, L, A>(
    items: readonly T[],
    f: (item: T, index: number) => Either<L, A>
  ): Either<L, A[]> {
    const values: A[] = []
    for (let i = 0; i < items.length; i++) {
      const result = f(items[i] as T, i)
      if (result.tag === 'left') return result as unknown as Either<L, A[]>
      values.push(result.value as A)
    }
    return Either.right(values)
  }

  /**
   * Turn an array of Eithers into an Either of an array: a Right holding
   * every Right value in input order, or the first Left.
   * An empty array gives `Right([])`. Nothing in it calls caller code, so it
   * never throws.
   *
   * This is Haskell's `sequence` (Data.Traversable). A tuple gives a tuple:
   * `[Either<string, number>, Either<HostError, string>]` gives
   * `Either<string | HostError, [number, string]>`, with no `as const`. An
   * array gives an array, and the Left is the union of the inputs' Lefts.
   *
   * @typeParam T - The array or tuple of Eithers.
   * @param items - The Eithers, in order.
   * @returns A Right holding the Right values in input order (a tuple for a
   *   tuple), or the first Left.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const port: Either<string, number> = Either.right(8080)
   * const host: Either<string, string> = Either.right('localhost')
   *
   * Either.sequence([host, port]) // Right(['localhost', 8080]), Either<string, [string, number]>
   * Either.sequence([host, Either.left('no port')]) // Left('no port')
   */
  static sequence<const T extends readonly unknown[]>(
    items: Eithers<T>
  ): Either<LeftOf<T[number]>, { -readonly [K in keyof T]: RightOf<T[K]> }> {
    const eithers = items as unknown as readonly Either<unknown, unknown>[]
    return Either.traverse(eithers, (m) => m) as unknown as Either<
      LeftOf<T[number]>,
      { -readonly [K in keyof T]: RightOf<T[K]> }
    >
  }

  /**
   * Like `sequence`, but collects every Left instead of stopping at the
   * first: a Right holding every Right value in input order when all are
   * Right, otherwise a Left holding every Left value in input order.
   * An empty array gives `Right([])`. Nothing in it calls caller code, so it
   * never throws.
   *
   * Use it for independent checks, such as the fields of a form, where the
   * caller wants every failure at once; use `sequence` or `Either.do` when a
   * later check depends on an earlier one.
   *
   * This is Haskell's `sequenceA` over `Validation [e]` (the `validation`
   * package). func-help has no `Validation` type: the Lefts come back as an
   * array, for the caller to combine (with `mapLeft` or `bimap`). A tuple
   * gives a tuple: `[Either<string, number>, Either<HostError, string>]`
   * gives `Either<(string | HostError)[], [number, string]>`, with no
   * `as const`. An array gives an array, and the Left array's element is the
   * union of the inputs' Lefts.
   *
   * @typeParam T - The array or tuple of Eithers.
   * @param items - The Eithers, in order.
   * @returns A Right holding the Right values in input order (a tuple for a
   *   tuple), or a Left holding every Left value in input order.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const name = (s: string): Either<string, string> =>
   *   s ? Either.right(s) : Either.left('name is required')
   * const age = (n: number): Either<string, number> =>
   *   n >= 0 ? Either.right(n) : Either.left('age must not be negative')
   *
   * Either.sequenceAll([name('Ada'), age(36)]).bimap(
   *   (errors) => errors.join('; '),
   *   ([n, a]) => ({ name: n, age: a })
   * ) // Right({ name: 'Ada', age: 36 })
   *
   * Either.sequenceAll([name(''), age(-1)]) // Left(['name is required', 'age must not be negative'])
   */
  static sequenceAll<const T extends readonly unknown[]>(
    items: Eithers<T>
  ): Either<LeftOf<T[number]>[], { -readonly [K in keyof T]: RightOf<T[K]> }> {
    const eithers = items as unknown as readonly Either<unknown, unknown>[]
    const lefts: unknown[] = []
    const rights: unknown[] = []
    for (const m of eithers) {
      if (m.tag === 'left') lefts.push(m.value)
      else rights.push(m.value)
    }
    return (lefts.length > 0
      ? Either.left(lefts)
      : Either.right(rights)) as unknown as Either<
      LeftOf<T[number]>[],
      { -readonly [K in keyof T]: RightOf<T[K]> }
    >
  }

  /* -----------------------------------------------------------------------
   * Extractors
   * -------------------------------------------------------------------- */

  /**
   * Collapse the Either into one value by handling both branches.
   * If `onLeft` or `onRight` throws, the error propagates from this call.
   *
   * This is Haskell's `either`, renamed after the common JavaScript name; the
   * Left handler comes first, as in Haskell.
   *
   * @typeParam B - The type both handlers return.
   * @param onLeft - Handles the Left value.
   * @param onRight - Handles the Right value.
   * @returns What the handler for this branch returns.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.left<string, number>('bad').fold(
   *   (e) => e.length,
   *   (n) => n
   * ) // 3
   */
  fold<B>(onLeft: (l: L) => B, onRight: (r: R) => B): B {
    return this.isRight() ? onRight(this.value as R) : onLeft(this.value as L)
  }

  /**
   * Extract the Right value or provide a default derived from the Left.
   * If `fallback` throws, the error propagates from this call.
   *
   * This is Haskell's `fromRight`, but it takes a function of the Left rather
   * than a plain default, so the fallback can use the error and is only
   * computed for a Left. For a constant default, write `() => value`:
   * `getOrElse(0)` does not compile.
   *
   * @param fallback - Builds the value to return for a Left, given the Left.
   * @returns The Right value, or `fallback(left)`.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.right<string, number>(3).getOrElse(() => 0) // 3
   * Either.left<string, number>('bad').getOrElse(() => 0) // 0
   * Either.left<string, number>('bad').getOrElse((e) => e.length) // 3
   */
  getOrElse(fallback: (l: L) => R): R {
    return this.isRight() ? (this.value as R) : fallback(this.value as L)
  }

  /**
   * Swap Left and Right branches.
   *
   * Haskell's base has no counterpart. The `either` package calls it
   * `swapEither`.
   *
   * @returns A Right holding the Left value, or a Left holding the Right value.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.left<string, number>('bad').swap() // Right('bad')
   */
  swap(): Either<R, L> {
    return this.isRight()
      ? Either.left(this.value as R)
      : Either.right(this.value as L)
  }

  /**
   * Pattern matching. If a handler throws, the error propagates from this call.
   *
   * Haskell has no counterpart; it uses `case` or `either`. Taking a handlers
   * object names each branch at the call site, and the handlers may return
   * different types. Name one type, as in `match<string>(…)`, when both
   * handlers return it.
   *
   * @typeParam B - The type the `left` handler returns.
   * @typeParam C - The type the `right` handler returns; defaults to `B`.
   * @param handlers - A `left` handler for a Left and a `right` handler for a
   *   Right.
   * @returns What the handler for this branch returns.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.right<string, number>(3).match({
   *   left: (e) => `Error: ${e}`,
   *   right: (n) => n * 2,
   * }) // 6, typed string | number
   */
  match<B, C = B>(handlers: { left: (l: L) => B; right: (r: R) => C }): B | C {
    return this.isRight()
      ? handlers.right(this.value as R)
      : handlers.left(this.value as L)
  }

  /* -----------------------------------------------------------------------
   * Do notation
   * -------------------------------------------------------------------- */

  /**
   * Run a `do` block over Either: Haskell's `do` notation, with `x <- m`
   * written `const x = yield* m`.
   *
   * Each `yield* m` binds the Right value of `m`, typed with no annotation. The
   * first Left stops the block there, and the result is that Left. The block
   * runs at once, so a throw in it propagates from this call. A plain `yield`
   * (without `*`) binds `unknown`; use `yield*`.
   *
   * When a yielded step is a Left, the block is abandoned there: a `catch` or
   * `finally` around the `yield*` does not run. Recover on the step itself, as
   * in `yield* m.catchError(…)`.
   *
   * The block runs in a loop, so it can `yield*` any number of times without
   * growing the stack. A block that calls itself is still plain recursion.
   *
   * The result's Left type is the union of the Left types of every Either the
   * block yields.
   *
   * @typeParam Y - The Eithers the block yields; inferred.
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s Eithers and returns
   *   the result.
   * @returns A Right holding what the block returns, or the first Left.
   * @throws TypeError When the block yields something other than an
   *   `Either`. The types rule this out; only a cast can reach it.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * const parsePort = (s: string): Either<string, number> => {
   *   const n = Number(s)
   *   return Number.isInteger(n) ? Either.right(n) : Either.left(`bad port ${s}`)
   * }
   * const lookupHost = (port: number): Either<Error, string> =>
   *   port === 80 ? Either.right('example.com') : Either.left(new Error('no host'))
   *
   * const address = Either.do(function* () {
   *   const port = yield* parsePort('80') // number
   *   const host = yield* lookupHost(port) // string
   *   return `${host}:${port}`
   * }) // Either<string | Error, string>, Right('example.com:80')
   */
  static do<Y extends Either<any, any>, A>(
    block: () => Generator<Y, A, unknown>
  ): Either<Y extends Either<infer L, any> ? L : never, A> {
    const iterator = block()
    let result = iterator.next()
    while (!result.done) {
      const m: unknown = result.value
      if (!(m instanceof Either)) {
        throw new TypeError('Either.do: the block must yield Eithers')
      }
      // Leave the generator suspended: closing it would run a `finally` in the
      // block, which the lazy types' do blocks don't do.
      if (m.tag === 'left') return m
      result = iterator.next(m.value)
    }
    return Either.right(result.value)
  }

  /**
   * Let `yield*` bind this Either inside a `do` block: yields this Either and
   * returns the Right value the block is resumed with.
   *
   * It exists for `yield*`, not for spreading: `[...either]` is a one-element
   * array holding this Either itself.
   *
   * @returns A generator that yields this Either once.
   * @example
   * import { Either } from '@b-jones-rfd/func-help'
   *
   * Either.do(function* () {
   *   const n = yield* Either.right<string, number>(2) // calls this method
   *   return n * 2
   * }) // Right(4)
   */
  *[Symbol.iterator](): Generator<this, R, unknown> {
    return (yield this) as R
  }
}
