import { Either, IO } from '@b-jones-rfd/func-help'

// Either.do: each yield* binds a Right value with its real type, the first
// Left stops the block, and the Left type is the union of every step's.

class InvalidHost {
  readonly host: string
  constructor(host: string) {
    this.host = host
  }
}

const parsePort = (s: string): Either<string, number> => {
  const n = Number(s)
  return Number.isInteger(n) && n > 0 && n < 65536
    ? Either.right(n)
    : Either.left(`'${s}' is not a port`)
}

const checkHost = (host: string): Either<InvalidHost, string> =>
  host.length > 0 ? Either.right(host) : Either.left(new InvalidHost(host))

const address = (host: string, port: string) =>
  Either.do(function* () {
    const p = yield* parsePort(port) // number
    const h = yield* checkHost(host) // string
    return `${h}:${p}`
  }) // Either<string | InvalidHost, string>

const describe = (host: string, port: string): string =>
  address(host, port).fold(
    (err) =>
      err instanceof InvalidHost
        ? `Error: '${err.host}' is not a host`
        : `Error: ${err}`,
    (addr) => `Listening on ${addr}`
  )

// IO.do: nothing runs until run(), and each step's value is typed.

const report = IO.do(function* () {
  const ok = yield* IO.of(describe('example.com', '8080'))
  const badPort = yield* IO.of(describe('example.com', 'http'))
  const badHost = yield* IO.of(describe('', '8080'))
  yield* IO.from(() => console.log([ok, badPort, badHost].join('\n')))
  return 3
}) // IO<number>

const lines = report.run()
console.log(`${lines} lines`)
