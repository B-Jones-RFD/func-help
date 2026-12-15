/**
 * Haskell's `do` notation for the package's monads, written as generator
 * functions. For callers who want a sequence of binds to read like
 * straight-line code.
 *
 * @module
 */

import type { Monad } from '../types.js'

/**
 * Runs a generator function as a monadic `do` block, for a monad of your own.
 *
 * For the package's own types, use their `do` instead (`Either.do`,
 * `Except.do`, `IO.do`, `AsyncIO.do`, `State.do`, `Reader.do`): it types every
 * binding and returns the concrete type, with no casts.
 *
 * You yield monadic values inside a generator, and the helper stitches the
 * `bind` / `map` calls together. It stays generic by taking the underlying
 * monad's `of` up front, because `Monad<T>` has no static `of` to call.
 *
 * The result is typed `Monad<A>`, because the helper cannot know which monad
 * `of` builds; cast it to the concrete monad (`as IO<number>`) to reach
 * `run()` or `fold()`.
 *
 * `yield* m` on a monad with a `[Symbol.iterator]` method that yields the
 * monad and returns the value it is resumed with (as the package's types
 * have) binds the value with its real type. A plain `yield m` works on any
 * `Monad`, but the binding is typed `any`, because TypeScript cannot relate a
 * yield's type to the value sent back in; annotate it.
 *
 * Unlike Haskell, the compiler does not check that every monad yielded in one
 * block is the same kind as `of` builds. Mixing kinds is a mistake that may go
 * unnoticed: running an `IO`, `AsyncIO`, `State` or `Reader` block fails with
 * a `TypeError` in most cases, but a mixed block can also give a result, or a
 * value of the wrong kind, with no error. Each package type's own `do` rejects
 * a mixed block at compile time, and `Either.do` and `Except.do` also throw a
 * `TypeError` if a cast gets past that.
 *
 * The monad's `bind` must call its function at most once each time it runs. A
 * generator can't be resumed twice from the same point, so, unlike Haskell's
 * `do`, a block over a list, or any monad that continues more than once,
 * gives wrong results with no error. Chain `bind` by hand there.
 *
 * When a yielded step fails, the block is abandoned at that `yield`: a
 * `catch` or `finally` around it does not run. Recover on the step itself,
 * before yielding it.
 *
 * A throw in the generator surfaces the way the underlying monad surfaces a throw in `bind`: from `run()` for IO, State or Reader, as a rejection of `run()`'s promise for AsyncIO, and from the `Do` call itself for Either or Except.
 *
 * @category Do
 * @example
 * import { Do, IO } from '@b-jones-rfd/func-help'
 *
 * const DoIO = Do.with(IO.of)
 *
 * const prog = DoIO(function* () {
 *   const a = yield* IO.of(1) // number
 *   const b = yield* IO.of(2) // number
 *   return a + b
 * }) as IO<number>
 *
 * prog.run() // 3
 */
export class Do {
  /**
   * Runs one `do` block, given the underlying monad's `of`.
   *
   * The block's monad comes from `of`, not from the yielded values, so a
   * block that yields nothing still has a monad to return.
   * If `gen` throws, the error surfaces as the underlying monad's `bind` surfaces it.
   *
   * Each `yield` calls `bind` inside the one before. Over a monad whose `bind`
   * calls its function at once (`Either`, `Except`, or a simple class of your
   * own), a long loop in the block therefore overflows the stack, with a
   * `RangeError`. `Either.do` and `Except.do` have no such limit.
   *
   * @typeParam A - The value the generator returns.
   * @param of - The underlying monad's `of`, used to start the block and wrap
   *   its return value.
   * @param gen - The generator function holding the block. Each `yield*` (or
   *   plain `yield`) binds a monadic value; its `return` is the block's
   *   result.
   * @returns A `Monad<A>` for the whole block; cast it to the concrete monad.
   * @example
   * import { Do, Either } from '@b-jones-rfd/func-help'
   *
   * const sum = Do.run(Either.of, function* () {
   *   const a = yield* Either.right<string, number>(1) // number
   *   const b = yield* Either.right<string, number>(2) // number
   *   return a + b
   * }) as Either<string, number>
   *
   * sum.fold((e) => e, (n) => `${n}`) // '3'
   */
  static run<A>(
    of: <T>(value: T) => Monad<T>,
    gen: () => Generator<Monad<any>, A, any>
  ): Monad<A> {
    const step = (
      iterator: Generator<Monad<any>, A, any>,
      result: IteratorResult<Monad<any>, A>
    ): Monad<A> =>
      result.done
        ? of(result.value)
        : result.value.bind((val) => step(iterator, iterator.next(val)))

    // Start the generator inside the monad, so a lazy monad (IO, State) runs
    // none of the block until it is run, and each run gets its own iterator.
    return of(undefined).bind(() => {
      const iterator = gen()
      return step(iterator, iterator.next())
    })
  }

  /**
   * Fixes the underlying monad's `of`, giving a runner for blocks in that
   * monad.
   *
   * Binding `of` once saves passing it to every block, as Haskell's `do`
   * infers the monad from context.
   * A throw in the generator surfaces as in {@link Do.run}.
   *
   * @param of - The underlying monad's `of`, used to start each block and
   *   wrap its return value.
   * @returns A function that takes a generator function and returns a
   *   `Monad<A>` for the block, as {@link Do.run} does; cast it to the
   *   concrete monad.
   * @example
   * import { Do, IO } from '@b-jones-rfd/func-help'
   *
   * const DoIO = Do.with(IO.of)
   *
   * const greeting = DoIO(function* () {
   *   const name = yield* IO.of('Ada') // string
   *   return `Hello, ${name}`
   * }) as IO<string>
   *
   * greeting.run() // 'Hello, Ada'
   */
  static with(of: <T>(value: T) => Monad<T>) {
    return <A>(gen: () => Generator<Monad<any>, A, any>) => Do.run(of, gen)
  }
}
