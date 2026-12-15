/**
 * Internal: type helpers that read the value types out of the package's
 * monads, for the tuple-aware `sequence`, `sequenceAll` and `concurrently`
 * signatures. Not exported from the package.
 *
 * `LeftOf`, `RightOf` and `ValueOf` are each a conditional on a naked type
 * parameter, so they distribute over a union: for an array of
 * `Either<string, number> | Either<Error, string>`, `LeftOf` gives
 * `string | Error`, the union of every element's Left. Written inline on
 * `T[number]`, the conditional would not distribute.
 *
 * @module
 */

import type { AsyncIO } from '../monads/AsyncIO.js'
import type { Either } from '../monads/Either.js'
import type { Except } from '../monads/Except.js'
import type { IO } from '../monads/IO.js'

/**
 * The parameter type of `Either.sequence` and `Either.sequenceAll`: each
 * element stays as it is when it is an `Either`, and is otherwise required to
 * be one (so a non-Either is a type error at the call).
 *
 * The array isn't typed by a constraint such as `readonly Either<any, any>[]`,
 * because a constraint is the contextual type of each element: an inline
 * `Either.right(1)` would then infer its Left from it as `any`. Here the
 * elements infer on their own (`Either<never, number>`).
 *
 * An element is `unknown` where the result's type is declared, and then an
 * inline element infers from what is required here. That is
 * `Either<never, never>`, because `Either<unknown, unknown>` would make
 * `Either.right(1)` an `Either<unknown, number>`, which doesn't fit the
 * declared type. `any` would fit too, but would let through a value of the
 * wrong type, such as `Either.left(3)` where the Left is declared `string`.
 *
 * Any other element keeps `Either<unknown, unknown>`. That accepts a tuple
 * with an optional item, whose type includes `undefined`, and a type
 * argument that names the values; `never` would reject both.
 */
export type Eithers<T> = {
  readonly [K in keyof T]: T[K] extends Either<any, any>
    ? T[K]
    : unknown extends T[K]
      ? Either<never, never>
      : Either<unknown, unknown>
}

/**
 * The parameter type of `Except.sequence`, as `Eithers` is for
 * `Either.sequence`: an inline `Except.failed(e)` would otherwise infer its
 * value type from a `readonly Except<any>[]` constraint as `any`. It picks
 * between `Except<never>` and `Except<unknown>` for the reasons given there.
 */
export type Excepts<T> = {
  readonly [K in keyof T]: T[K] extends Except<any>
    ? T[K]
    : unknown extends T[K]
      ? Except<never>
      : Except<unknown>
}

/**
 * The parameter type of `IO.sequence`, as `Excepts` is for `Except.sequence`:
 * an inline `IO.failed(e)` would otherwise infer its value type from a
 * `readonly IO<any>[]` constraint as `any`.
 *
 * The fallback is `IO<never>`, not `IO<unknown>`, because where the result's
 * type is declared it is what an inline element infers from: `IO.failed(e)`
 * would become `IO<unknown>`, which doesn't fit the declared type. Unlike
 * `Excepts`, it rejects a tuple with an optional item.
 */
export type IOs<T> = {
  readonly [K in keyof T]: T[K] extends IO<any> ? T[K] : IO<never>
}

/**
 * The parameter type of `AsyncIO.sequence` and `AsyncIO.concurrently`, as
 * `IOs` is for `IO.sequence`.
 */
export type AsyncIOs<T> = {
  readonly [K in keyof T]: T[K] extends AsyncIO<any> ? T[K] : AsyncIO<never>
}

/** The Left type of an `Either`, or the union of them for a union. */
export type LeftOf<E> = E extends Either<infer L, any> ? L : never

/** The Right type of an `Either`, or the union of them for a union. */
export type RightOf<E> = E extends Either<any, infer R> ? R : never

/**
 * The value type of an `Except`, `IO` or `AsyncIO`. The classes' private
 * members keep one from matching another.
 */
export type ValueOf<M> =
  M extends Except<infer A>
    ? A
    : M extends IO<infer A>
      ? A
      : M extends AsyncIO<infer A>
        ? A
        : never
