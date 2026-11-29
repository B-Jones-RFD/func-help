import type { Monad } from '../types.js'
/**
 * Do notation helper
 *
 * Do provides static helpers to interpret generator functions as monadic
 * “do” blocks.  We keep it generic by accepting the `of` constructor for the
 * underlying monad up front.
 *
 * This utility lets you write monadic code with a generator syntax that feels
 * similar to Haskell’s "do" blocks.  You yield monadic values inside a
 * generator, and the helper stitches the `flatMap` / `map` calls together.
 *
 * A throw in the generator surfaces the way the underlying monad surfaces a throw in `flatMap`: from `run()` for IO or State, as a rejection of `run()`'s promise for AsyncIO, and from the `Do` call itself for Either or Except.
 *
 * @example
 * import { IO } from './IO'
 *
 * const DoIO = Do.with(IO.of);
 *
 * const prog = DoIO(function* () {
 *  const a = yield IO.of(1);
 *  const b = yield IO.of(2);
 *  return a + b;
 * });
 *
 * const result = prog.run()
 * // result: 3
 */
export class Do {
  /**
   * Fully generic runner—pass the underlying monad’s `of` and a generator
   * function; get back a *single* monadic value that represents the whole
   * block.
   * If `gen` throws, the error surfaces as the underlying monad's `flatMap` surfaces it.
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
   * Convenience: partially apply the monad constructor `of`, getting a helper
   * that feels *exactly* like Haskell’s `do`.
   * A throw in the generator surfaces as in {@link Do.run}.
   */
  static with(of: <T>(value: T) => Monad<T>) {
    return <A>(gen: () => Generator<Monad<any>, A, any>) => Do.run(of, gen)
  }
}
