/**
 * The `Except` monad: a computation that either failed with an `Error` or
 * succeeded with a value, for callers who want throw-free error handling
 * without choosing an error type.
 *
 * @module
 */

import type { Monad, Unit } from '../types.js'
import { Either } from './Either.js'
import { toError } from '../utils/toError.js'
import type { Excepts, ValueOf } from '../utils/typeOf.js'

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
   * Lift a value into an ok `Except`; the same as `ok`.
   *
   * This is Haskell's `pure`, under the name every type in this package shares.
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
   * Haskell's base has no counterpart. The nearest is `maybeToRight` (the
   * `either` package), which takes a `Maybe`.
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
   * // port.isFailed() === true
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
   * Haskell has no counterpart: it is the bridge from code that throws into
   * `Except`; no other member captures throws.
   * Without `onError`, a thrown value that is not an Error is wrapped in one,
   * with the original kept as its `cause`; if the value can't be turned into
   * a string, the message is `'Non-Error value thrown'`.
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
      // A thrown value need not be an Error; toError wraps it so the failure
      // branch always holds one, and keeps the original as the cause.
      return Except.failed(onError ? onError(e) : toError(e))
    }
  }

  /**
   * Turn an `Either` whose Left is an `Error` into an `Except`: a Right
   * becomes ok, a Left becomes a failure holding the same `Error`.
   *
   * This is Haskell's `except`, named after the package's `from*`
   * constructors. Any Left type that is an `Error` (or a subclass) is
   * accepted; for another Left, `mapLeft` it to an `Error` first. Nothing in
   * it calls caller code, so it never throws.
   *
   * @typeParam A - The Right (ok) value type.
   * @param either - The `Either` to convert.
   * @returns Ok holding the Right value, or failed holding the Left `Error`.
   * @example
   * import { Either, Except } from '@b-jones-rfd/func-help'
   *
   * const parsePort = (s: string): Either<string, number> =>
   *   /^\d+$/.test(s) ? Either.right(Number(s)) : Either.left(`bad port '${s}'`)
   *
   * Except.fromEither(parsePort('80').mapLeft((m) => new Error(m))) // ok 80
   * Except.fromEither(parsePort('x').mapLeft((m) => new Error(m)))
   * // failed: bad port 'x'
   */
  static fromEither<A>(either: Either<Error, A>): Except<A> {
    return either.fold<Except<A>>(
      (e) => Except.failed(e),
      (a) => Except.ok(a)
    )
  }

  /* -----------------------------------------------------------------------
   * Inspectors
   * -------------------------------------------------------------------- */

  /**
   * Report whether this `Except` failed.
   *
   * Plays the part of Haskell's `isLeft` (Data.Either), named to pair with
   * `failed`.
   *
   * It does not narrow the type; use `fold` or `match` to reach the error.
   *
   * @returns `true` if this `Except` is failed.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.failed(new Error('bad')).isFailed() // true
   */
  isFailed(): boolean {
    return this.tag === 'failed'
  }

  /**
   * Report whether this `Except` is ok.
   *
   * Plays the part of Haskell's `isRight` (Data.Either), named to pair with
   * `ok`.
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
   * This is Haskell's `fmap`, named `map` after `Array.prototype.map`.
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
   * Replace the success value with `value`, keeping everything else.
   *
   * This is Haskell's `<$` (Data.Functor), or `$>` flipped; operators aren't
   * available, so it takes the name PureScript and fp-ts use. `value` is
   * taken as it is, not computed: use `map` to compute it from the value.
   * Give `B` to widen the type, as in `as<T | undefined>(value)`.
   *
   * A failure is returned as it is, holding the same `Error`. It calls no
   * caller code, so it never throws.
   *
   * @typeParam B - The new value type.
   * @param value - The value to put in place of the success value.
   * @returns An ok holding `value`, or this failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.ok(3).as('done') // ok('done')
   */
  as<B>(value: B): Except<B> {
    return this.map(() => value)
  }

  /**
   * Replace the success value with `Unit` (`undefined`), keeping everything
   * else: for a computation run only for its effect.
   *
   * This is Haskell's `void` (Data.Functor). `.void()` would read as the
   * operator, so it is named for the `Unit` it returns, as fp-ts names it.
   *
   * A failure is returned as it is, holding the same `Error`. It calls no
   * caller code, so it never throws.
   *
   * @returns An ok holding `undefined`, or this failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.ok(3).asUnit() // ok(undefined)
   */
  asUnit(): Except<Unit> {
    return this.map((): Unit => undefined)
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

  /**
   * Flatten an `Except` holding an `Except` into one: the outer failure, or
   * else the inner `Except`, which may itself be a failure.
   *
   * This is Haskell's `join` (Control.Monad). It is a static, like
   * `Except.sequence`, because a method can't require its value to be an
   * `Except` itself without a `this` parameter. `Except.join(m)` is the same as
   * `m.bind((inner) => inner)`.
   *
   * It calls no caller code, so it never throws.
   *
   * @typeParam A - The inner ok value type.
   * @param nested - The nested `Except`.
   * @returns The outer failure, or the inner `Except`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.join(Except.ok(Except.ok(1))) // ok(1)
   */
  static join<A>(nested: Except<Except<A>>): Except<A> {
    return nested.bind((inner) => inner)
  }

  /**
   * Run a side effect with the ok value, keeping this `Except` as it is; a
   * failure passes through without calling `f`.
   *
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure.
   *
   * Haskell has no counterpart; the name matches `IO#tap` and `AsyncIO#tap`.
   *
   * @param f - The side effect, given the ok value; its return is ignored.
   * @returns This `Except`.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const seen: number[] = []
   * Except.ok(7).tap((n) => {
   *   seen.push(n)
   * }) // ok 7, and seen is [7]
   */
  tap(f: (a: A) => void): Except<A> {
    if (this.tag === 'ok') f(this.value as A)
    return this
  }

  /* -----------------------------------------------------------------------
   * Failure side
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to the error; an ok value passes through unchanged.
   *
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure.
   *
   * This is Haskell's `withExcept`, renamed to match `Either#mapLeft`. `f`
   * must return an `Error`, because an `Except` always fails with one; to
   * leave `Error` behind, use `toEither().mapLeft(…)`.
   *
   * @param f - The function to apply to the error.
   * @returns Failed holding `f(error)`, or this ok value.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.failed<number>(new Error('timeout')).mapError(
   *   (e) => new Error(`loading config: ${e.message}`, { cause: e })
   * ) // failed: loading config: timeout
   */
  mapError(f: (e: Error) => Error): Except<A> {
    return this.tag === 'failed' ? Except.failed(f(this.value as Error)) : this
  }

  /**
   * Recover from a failure: `handler` gets the error and its `Except` replaces
   * this one. An ok value passes through without calling `handler`.
   *
   * If `handler` throws, the error propagates from this call; it is not
   * captured as a failure.
   *
   * This is Haskell's `catchError` (MonadError). The handler must keep the
   * value type: it returns `Except<A>`.
   *
   * @param handler - Given the error, returns the `Except` to use instead.
   * @returns The `Except` `handler` returns, or this ok value.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.failed<number>(new Error('no port')).catchError(() =>
   *   Except.ok(8080)
   * ) // ok 8080
   */
  catchError(handler: (e: Error) => Except<A>): Except<A> {
    return this.tag === 'failed' ? handler(this.value as Error) : this
  }

  /* -----------------------------------------------------------------------
   * Many values
   * -------------------------------------------------------------------- */

  /**
   * Apply `f` to each item in order and collect the values into one array;
   * the first failure stops it, and `f` is not called for the items after.
   * An empty array gives ok `[]`.
   *
   * If `f` throws, the error propagates from this call; it is not captured as a
   * failure.
   *
   * This is Haskell's `traverse` (also `mapM`). Like `Array#map`, `f` also
   * gets the item's index.
   *
   * @typeParam T - The item type.
   * @typeParam A - The value type `f` returns.
   * @param items - The items, in order.
   * @param f - Turns one item into an `Except`, given the item and its index.
   * @returns Ok holding every value in input order, or the first failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * const parsePort = (s: string): Except<number> =>
   *   /^\d+$/.test(s)
   *     ? Except.ok(Number(s))
   *     : Except.failed(new Error(`'${s}' is not a port`))
   *
   * Except.traverse(['80', '443'], parsePort) // ok [80, 443]
   * Except.traverse(['80', 'http'], parsePort) // failed: 'http' is not a port
   */
  static traverse<T, A>(
    items: readonly T[],
    f: (item: T, index: number) => Except<A>
  ): Except<A[]> {
    const values: A[] = []
    for (let i = 0; i < items.length; i++) {
      const result = f(items[i] as T, i)
      if (result.tag === 'failed') return result as unknown as Except<A[]>
      values.push(result.value as A)
    }
    return Except.ok(values)
  }

  /**
   * Turn an array of `Except`s into an `Except` of an array: ok holding every
   * value in input order, or the first failure.
   * An empty array gives ok `[]`. Nothing in it calls caller code, so it
   * never throws.
   *
   * This is Haskell's `sequence` (Data.Traversable). A tuple gives a tuple:
   * `[Except<number>, Except<string>]` gives `Except<[number, string]>`, with
   * no `as const`. An array gives an array.
   *
   * @typeParam T - The array or tuple of `Except`s.
   * @param items - The `Except`s, in order.
   * @returns Ok holding the values in input order (a tuple for a tuple), or
   *   the first failure.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.sequence([Except.ok('localhost'), Except.ok(8080)])
   * // ok ['localhost', 8080], Except<[string, number]>
   * Except.sequence([Except.ok('localhost'), Except.failed(new Error('no port'))])
   * // failed: no port
   */
  static sequence<const T extends readonly unknown[]>(
    items: Excepts<T>
  ): Except<{ -readonly [K in keyof T]: ValueOf<T[K]> }> {
    const excepts = items as unknown as readonly Except<unknown>[]
    return Except.traverse(excepts, (m) => m) as unknown as Except<{
      -readonly [K in keyof T]: ValueOf<T[K]>
    }>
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
   * Unlike `fold`'s, the handlers may return different types. Name one type, as
   * in `match<string>(…)`, when both return it.
   * If a handler throws, the error propagates from this call.
   *
   * @typeParam B - The type the `failed` handler returns.
   * @typeParam C - The type the `ok` handler returns; defaults to `B`.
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
  match<B, C = B>(handlers: {
    failed: (e: Error) => B
    ok: (a: A) => C
  }): B | C {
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
   * This is Haskell's `fromRight`, but it takes a function of the error
   * rather than a plain default, so the fallback can use the error and is
   * only computed on failure. For a constant default, write `() => value`:
   * `getOrElse(0)` does not compile.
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

  /**
   * Turn this `Except` into an `Either`: ok becomes a Right, a failure
   * becomes a Left holding the same `Error`.
   *
   * This is Haskell's `runExcept`. From there `mapLeft` can change the error
   * type, which `mapError` can't. Nothing in it calls caller code, so it never
   * throws.
   *
   * @returns A Right holding the ok value, or a Left holding the error.
   * @example
   * import { Except } from '@b-jones-rfd/func-help'
   *
   * Except.failed<number>(new Error('bad'))
   *   .toEither()
   *   .mapLeft((e) => e.message) // Left('bad')
   */
  toEither(): Either<Error, A> {
    return this.fold<Either<Error, A>>(
      (e) => Either.left(e),
      (a) => Either.right(a)
    )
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
   * When a yielded step is a failure, the block is abandoned there: a `catch` or
   * `finally` around the `yield*` does not run. Recover on the step itself, as
   * in `yield* m.catchError(…)`.
   *
   * The block runs in a loop, so it can `yield*` any number of times without
   * growing the stack. A block that calls itself is still plain recursion.
   *
   * @typeParam A - The value the block returns.
   * @param block - A generator function that `yield*`s Excepts and returns
   *   the result.
   * @returns An ok `Except` holding what the block returns, or the first
   *   failure.
   * @throws TypeError When the block yields something other than an
   *   `Except`. The types rule this out; only a cast can reach it.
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
    const iterator = block()
    let result = iterator.next()
    while (!result.done) {
      const m: unknown = result.value
      if (!(m instanceof Except)) {
        throw new TypeError('Except.do: the block must yield Excepts')
      }
      // Leave the generator suspended: closing it would run a `finally` in the
      // block, which the lazy types' do blocks don't do.
      if (m.tag === 'failed') return m
      result = iterator.next(m.value)
    }
    return Except.ok(result.value)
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
