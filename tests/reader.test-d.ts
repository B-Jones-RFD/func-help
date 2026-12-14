import { describe, it, expectTypeOf } from 'vitest'
import { Reader, State, type Unit } from '../src/index.js'

type Logger = (msg: string) => void
type Env = { baseUrl: string; log: Logger }

describe('Reader constructors', () => {
  it('should type of by its type arguments', () => {
    expectTypeOf(Reader.of<Env, number>(1)).toEqualTypeOf<Reader<Env, number>>()
    expectTypeOf(Reader.of(1)).toEqualTypeOf<Reader<unknown, number>>()
  })

  it('should type ask as Reader<R, R>', () => {
    expectTypeOf(Reader.ask<Env>()).toEqualTypeOf<Reader<Env, Env>>()
  })

  it('should infer asks from the function', () => {
    expectTypeOf(Reader.asks((env: Env) => env.baseUrl)).toEqualTypeOf<
      Reader<Env, string>
    >()
  })

  it('should type run by the environment and the value', () => {
    const r = Reader.asks((env: Env) => env.baseUrl)
    expectTypeOf(r.run).parameter(0).toEqualTypeOf<Env>()
    expectTypeOf(r.run).returns.toEqualTypeOf<string>()
  })
})

describe('Reader variance', () => {
  it('should fit a reader over part of the environment where the whole is supplied', () => {
    const logOnly = Reader.asks((env: { log: Logger }) => env.log('hi'))
    const wide: Reader<Env, void> = logOnly
    expectTypeOf(wide).toEqualTypeOf<Reader<Env, void>>()
  })

  it('should reject a reader over the whole where a part is supplied', () => {
    const whole = Reader.ask<Env>()
    // @ts-expect-error a Reader<Env, …> needs more than { log } supplies
    const narrow: Reader<{ log: Logger }, Env> = whole
    void narrow
  })

  it('should be covariant in the value', () => {
    const literal = Reader.of<Env, 'a'>('a')
    const widened: Reader<Env, string> = literal
    expectTypeOf(widened).toEqualTypeOf<Reader<Env, string>>()
  })

  it('should reject a narrower value type', () => {
    const wide = Reader.of<Env, string>('a')
    // @ts-expect-error a Reader<Env, string> may produce something other than 'a'
    const narrow: Reader<Env, 'a'> = wide
    void narrow
  })
})

describe('Reader.map and Reader.bind', () => {
  const base = Reader.asks((env: Env) => env.baseUrl)

  it('should type map with the new value and the same environment', () => {
    expectTypeOf(base.map((u) => u.length)).toEqualTypeOf<Reader<Env, number>>()
  })

  it('should type bind by the next reader, keeping the environment', () => {
    expectTypeOf(
      base.bind((u) => Reader.of<Env, boolean>(u.length > 0))
    ).toEqualTypeOf<Reader<Env, boolean>>()
  })

  it('should accept a next reader over part of the environment', () => {
    const logIt = (u: string) =>
      Reader.asks((env: { log: Logger }) => env.log(u))
    expectTypeOf(base.bind(logIt)).toEqualTypeOf<Reader<Env, void>>()
  })

  it('should reject a next reader over an unrelated environment', () => {
    const unrelated = () => Reader.of<number, string>('x')
    // @ts-expect-error a Reader<number, …> can't run with an Env
    base.bind(unrelated)
  })
})

describe('Reader.local', () => {
  const base = Reader.asks((env: Env) => env.baseUrl)

  it('should keep the Reader type and give f the environment', () => {
    const r = base.local((env) => {
      expectTypeOf(env).toEqualTypeOf<Env>()
      return env
    })
    expectTypeOf(r).toEqualTypeOf<Reader<Env, string>>()
  })

  it('should reject an f that returns a different type', () => {
    // @ts-expect-error f must return the environment type
    base.local(() => 1)
  })
})

describe('Reader.local with a different outer environment', () => {
  it('should run with the environment f takes', () => {
    const base = Reader.asks((env: Env) => env.baseUrl)
    const fromHost = base.local((host: string) => ({
      baseUrl: `https://${host}`,
      log: () => {},
    }))
    expectTypeOf(fromHost).toEqualTypeOf<Reader<string, string>>()
  })
})

describe('Reader.local inference', () => {
  type View = { view: string }
  type BaseEnv = { baseUrl: string; log: Logger }
  type RequestEnv = BaseEnv & { requestId: string }

  describe('when adding a field one use case needs', () => {
    const shown = Reader.asks((env: Env & View) => `${env.baseUrl}/${env.view}`)

    it('should infer R2 from the parameter annotation', () => {
      const r = shown.local((env: Env) => ({ ...env, view: 'list' }))
      expectTypeOf(r).toEqualTypeOf<Reader<Env, string>>()
    })

    it('should take R2 from an explicit type argument', () => {
      const r = shown.local<Env>((env) => {
        expectTypeOf(env).toEqualTypeOf<Env>()
        return { ...env, view: 'list' }
      })
      expectTypeOf(r).toEqualTypeOf<Reader<Env, string>>()
    })

    it('should keep R when f is not annotated', () => {
      const r = shown.local((env) => {
        expectTypeOf(env).toEqualTypeOf<Env & View>()
        return { ...env, view: 'list' }
      })
      expectTypeOf(r).toEqualTypeOf<Reader<Env & View, string>>()
    })
  })

  describe('when adding a request id to a base environment', () => {
    const handle = Reader.asks((env: RequestEnv) =>
      env.log(`[${env.requestId}] ${env.baseUrl}`)
    )

    it('should infer R2 from the parameter annotation', () => {
      const r = handle.local((env: BaseEnv) => ({ ...env, requestId: 'r-1' }))
      expectTypeOf(r).toEqualTypeOf<Reader<BaseEnv, void>>()
    })

    it('should take R2 from an explicit type argument', () => {
      const r = handle.local<BaseEnv>((env) => {
        expectTypeOf(env).toEqualTypeOf<BaseEnv>()
        return { ...env, requestId: 'r-1' }
      })
      expectTypeOf(r).toEqualTypeOf<Reader<BaseEnv, void>>()
    })

    it('should keep R when f is not annotated', () => {
      const r = handle.local((env) => {
        expectTypeOf(env).toEqualTypeOf<RequestEnv>()
        return { ...env, requestId: 'r-1' }
      })
      expectTypeOf(r).toEqualTypeOf<Reader<RequestEnv, void>>()
    })

    it('should fit where only the base environment is supplied', () => {
      const forBase: Reader<BaseEnv, void> = handle.local((env: BaseEnv) => ({
        ...env,
        requestId: 'r-1',
      }))
      expectTypeOf(forBase.run).parameter(0).toEqualTypeOf<BaseEnv>()
    })

    it('should reject an f that returns the base environment unchanged', () => {
      // @ts-expect-error BaseEnv has no requestId
      handle.local((env: BaseEnv) => env)
    })
  })
})

describe('Reader.do', () => {
  const logIt = (msg: string) =>
    Reader.asks((env: { log: Logger }) => env.log(msg))
  const baseUrl = Reader.asks((env: { baseUrl: string }) => env.baseUrl)

  it('should type each binding and return Reader<R, A>', () => {
    const program = Reader.do(function* () {
      const env = yield* Reader.ask<Env>()
      expectTypeOf(env).toEqualTypeOf<Env>()
      const u = yield* Reader.asks((e: Env) => e.baseUrl)
      expectTypeOf(u).toEqualTypeOf<string>()
      return u.length
    })
    expectTypeOf(program).toEqualTypeOf<Reader<Env, number>>()
  })

  it('should reject incompatible environments, another monad, or one outside the named environment', () => {
    function* mismatched() {
      yield* Reader.ask<number>()
      return yield* Reader.ask<string>()
    }
    // @ts-expect-error number and string environments don't fit together
    Reader.do(mismatched)

    function* withState() {
      yield* State.get<number>()
      return 1
    }
    // @ts-expect-error a State is not a Reader
    Reader.do(withState)

    function* other() {
      return yield* Reader.ask<{ other: number }>()
    }
    // @ts-expect-error Env has no `other`
    Reader.do<Env, { other: number }>(other)
  })

  it('should infer the whole environment when one step names it', () => {
    const logFirst = Reader.do(function* () {
      yield* logIt('start')
      const env = yield* Reader.ask<Env>()
      return env.baseUrl
    })
    expectTypeOf(logFirst).toEqualTypeOf<Reader<Env, string>>()

    const askFirst = Reader.do(function* () {
      const env = yield* Reader.ask<Env>()
      yield* logIt('start')
      return env.baseUrl
    })
    expectTypeOf(askFirst).toEqualTypeOf<Reader<Env, string>>()

    const withOf = Reader.do(function* () {
      const n = yield* Reader.of(1)
      const env = yield* Reader.ask<Env>()
      return `${env.baseUrl}${n}`
    })
    expectTypeOf(withOf).toEqualTypeOf<Reader<Env, string>>()
  })

  it('should need the environment named when only separate parts are yielded', () => {
    function* separate() {
      yield* logIt('start')
      return yield* baseUrl
    }
    // @ts-expect-error nothing names an environment with both log and baseUrl
    Reader.do(separate)
    expectTypeOf(Reader.do<Env, string>(separate)).toEqualTypeOf<
      Reader<Env, string>
    >()
  })

  it('should type a block that yields nothing as Reader<unknown, A>', () => {
    expectTypeOf(
      Reader.do(function* () {
        return 1
      })
    ).toEqualTypeOf<Reader<unknown, number>>()
  })
})

describe('Reader helper types', () => {
  it('should infer the most specific environment through join', () => {
    const nested = {} as Reader<Env, Reader<{ log: Logger }, string>>
    expectTypeOf(Reader.join(nested)).toEqualTypeOf<Reader<Env, string>>()
  })

  it('should keep the environment type through as and asUnit', () => {
    const base = Reader.asks((env: Env) => env.baseUrl)
    expectTypeOf(base.as(1)).toEqualTypeOf<Reader<Env, number>>()
    expectTypeOf(base.asUnit()).toEqualTypeOf<Reader<Env, Unit>>()
  })

  it('should stay contravariant in the environment after asUnit', () => {
    const logOnly = Reader.asks((env: { log: Logger }) => env.log('hi'))
    const forEnv: Reader<Env, Unit> = logOnly.asUnit()
    void forEnv
  })
})
