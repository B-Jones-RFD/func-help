/**
 * Haskell's `do` notation for the package's monads, written as generator
 * functions. For callers who want a sequence of binds to read like
 * straight-line code.
 *
 * @module
 */

import type { Monad } from '../types.js'

/**
 * Runs a generator function as a monadic `do` block.
 *
 * You yield monadic values inside a generator, and the helper stitches the
 * `flatMap` / `map` calls together. It stays generic by taking the underlying
 * monad's `of` up front, because `Monad<T>` has no static `of` to call.
 *
 * The result is typed `Monad<A>`, because the helper cannot know which monad
 * `of` builds; cast it to the concrete monad (`as IO<number>`) to reach
 * `run()` or `fold()`.
 *
 * Each `yield` expression is typed `any`, because TypeScript cannot relate a
 * yield's type to the value sent back in; annotate the binding instead.
 *
 * Unlike Haskell, the compiler does not check that every monad yielded in one
 * block is the same kind as `of` builds; mixing kinds fails at run time.
 *
 * A throw in the generator surfaces the way the underlying monad surfaces a throw in `flatMap`: from `run()` for IO or State, as a rejection of `run()`'s promise for AsyncIO, and from the `Do` call itself for Either or Except.
 *
 * @category Do
 * @example
 * import { Do, IO } from '@b-jones-rfd/func-help'
 *
 * const DoIO = Do.with(IO.of)
 *
 * const prog = DoIO(function* () {
 *   const a: number = yield IO.of(1)
 *   const b: number = yield IO.of(2)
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
   * If `gen` throws, the error surfaces as the underlying monad's `flatMap` surfaces it.
   *
   * @typeParam A - The value the generator returns.
   * @param of - The underlying monad's `of`, used to start the block and wrap
   *   its return value.
   * @param gen - The generator function holding the block. Each `yield`
   *   binds a monadic value; its `return` is the block's result.
   * @returns A `Monad<A>` for the whole block; cast it to the concrete monad.
   * @example
   * import { Do, Either } from '@b-jones-rfd/func-help'
   *
   * const sum = Do.run(Either.of, function* () {
   *   const a: number = yield Either.right<number, string>(1)
   *   const b: number = yield Either.right<number, string>(2)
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
        : result.value.flatMap((val) => step(iterator, iterator.next(val)))

    // Start the generator inside the monad, so a lazy monad (IO, State) runs
    // none of the block until it is run, and each run gets its own iterator.
    return of(undefined).flatMap(() => {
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
   *   const name: string = yield IO.of('Ada')
   *   return `Hello, ${name}`
   * }) as IO<string>
   *
   * greeting.run() // 'Hello, Ada'
   */
  static with(of: <T>(value: T) => Monad<T>) {
    return <A>(gen: () => Generator<Monad<any>, A, any>) => Do.run(of, gen)
  }
}
