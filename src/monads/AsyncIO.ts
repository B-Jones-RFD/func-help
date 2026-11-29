import type { Monad } from '../types.js'

/**
 * Async IO Monad
 *
 * The Async IO monad captures side‑effectful async computations in a safe, referentially
 * transparent wrapper that can be composed without executing the effects
 * until `.run()` is invoked.
 *
 * Every error, including a synchronous throw from the `from` effect or a throw in
 * a caller-supplied function, rejects the promise `run()` returns; `run()` never
 * throws.
 *
 * @example
 * type Unit = void;
 * const now: IO<Date> = IO.from(() => new Date());
 *
 * const putStrLn = (msg: string): IO<Unit> => IO.from(() => {
 *   console.log(msg);
 * });
 *
 * const showTime: IO<Unit> = now
 *   .map(date => date.toISOString())
 *   .flatMap(putStrLn);
 *
 * showTime.run();
 */
export class AsyncIO<A> implements Monad<A> {
  private constructor(private readonly effect: () => Promise<A>) {}

  /* -----------------------------------------------------------------------
   * Static constructors
   * -------------------------------------------------------------------- */

  /** Pure lifts a value in to the AsyncIO context */
  static of<A>(value: A): AsyncIO<A> {
    return new AsyncIO(() => Promise.resolve(value))
  }

  /**
   * Wrap a side effect in AsyncIO
   * If `effect` throws synchronously or its promise rejects, the promise
   * `run()` returns rejects with that error.
   */
  static from<A>(effect: () => Promise<A>): AsyncIO<A> {
    return new AsyncIO(effect)
  }

  /* -----------------------------------------------------------------------
   * Monad operations
   * -------------------------------------------------------------------- */

  /**
   * Execute the encapsulated effect and obtain its result.
   * Any error, including one the effect throws before returning a promise,
   * rejects the returned promise.
   */
  run(): Promise<A> {
    try {
      return this.effect()
    } catch (e) {
      return Promise.reject(e)
    }
  }

  /**
   * Map the value.
   * If `f` throws, the promise returned by `run()` rejects with that error.
   * @typeParam B New value type
   */
  map<B>(f: (a: A) => B): AsyncIO<B> {
    return new AsyncIO(() => this.effect().then(f))
  }

  /**
   * Monad bind / flatMap / chain.
   * If `f` throws, the promise returned by `run()` rejects with that error.
   * @typeParam B New value type
   */
  flatMap<B>(f: (a: A) => AsyncIO<B>): AsyncIO<B> {
    return new AsyncIO(() => this.effect().then((a) => f(a).run()))
  }

  /**
   * Alias of {@link flatMap}. If `f` throws, the promise returned by `run()`
   * rejects with that error.
   */
  bind = this.flatMap

  /**
   * Perform an additional side effect with the current value, keeping the original result.
   * If `sideEffect` throws, the promise returned by `run()` rejects with that error.
   */
  tap(sideEffect: (a: A) => void): AsyncIO<A> {
    return new AsyncIO(() =>
      this.effect().then((a) => {
        sideEffect(a)
        return a
      })
    )
  }
}
