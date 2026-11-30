/**
 * Internal: turns a thrown value into an `Error`, for the members that
 * capture throws (`Except.tryCatch`, and through it `IO#attempt`, and
 * `AsyncIO#attempt`). Not exported from the package.
 *
 * @module
 */

/** The message used when a thrown value cannot be turned into a string. */
const UNPRINTABLE = 'Non-Error value thrown'

/**
 * Returns `e` if it is an `Error`; otherwise wraps it in a new `Error` whose
 * message is `String(e)` and whose `cause` is `e`.
 *
 * `String(e)` itself throws for some values (an object with no prototype,
 * or a `toString` that throws). Those get a fixed message instead, so a
 * member that promises to capture a throw never throws while wrapping one.
 *
 * @param e - The thrown value.
 * @returns `e` itself, or an `Error` holding it as `cause`.
 */
export const toError = (e: unknown): Error => {
  if (e instanceof Error) return e
  let message: string
  try {
    message = String(e)
  } catch {
    message = UNPRINTABLE
  }
  return new Error(message, { cause: e })
}
