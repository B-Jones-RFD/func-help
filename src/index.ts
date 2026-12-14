/**
 * Haskell-style functional helpers for TypeScript, as classes: `Either`,
 * `Except`, `IO`, `AsyncIO`, `State`, `Reader`, and `do` notation over
 * generators (`Either.do`, `IO.do`, …, and `Do` for your own monads). The
 * types convert into one another (`Except.fromEither`, `IO.fromExcept`,
 * `AsyncIO.fromIO`, `AsyncIO.fromExcept`), `attempt` turns a throw back into
 * data, and many values combine into one (`sequence`, `Either.sequenceAll`,
 * `traverse`, `AsyncIO.mapConcurrently`, `AsyncIO.concurrently`). Small
 * helpers cover the rest: `join` flattens a nested value, `as` and `asUnit`
 * replace one, and `IO.failed` and `AsyncIO.failed` build a failing effect.
 * Every export is listed here; anything not re-exported is internal.
 *
 * @module
 */

export type { AsyncEffect, Effect, Monad, StatePair, Unit } from './types.js'

export { AsyncIO } from './monads/AsyncIO.js'
export { Either } from './monads/Either.js'
export { Except } from './monads/Except.js'
export { IO } from './monads/IO.js'
export { Reader } from './monads/Reader.js'
export { State } from './monads/State.js'

export { Do } from './utils/Do.js'
