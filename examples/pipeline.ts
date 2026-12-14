import { AsyncIO, Either, Except, IO } from '@b-jones-rfd/func-help'

// A pipeline that moves between the types: an IO reads a setting, an Either
// parses it, Except carries the failure as an Error into AsyncIO, an async
// lookup may reject, and attempt turns any failure back into data.
// connectResult, at the end, ends in an Either in one chain.

// Stands in for the environment.
const settings: Record<string, string> = {
  api: '8080',
  admin: 'http',
  legacy: '9000',
}

const readSetting = (name: string): IO<string> =>
  IO.from(() => settings[name] ?? '')

const parsePort = (s: string): Either<string, number> => {
  const n = Number(s)
  return Number.isInteger(n) && n > 0 && n < 65536
    ? Either.right(n)
    : Either.left(`'${s}' is not a port`)
}

// An async lookup that rejects for one port.
const lookupService = (port: number): AsyncIO<string> =>
  AsyncIO.from(() =>
    port === 9000
      ? Promise.reject(new Error(`nothing is listening on ${port}`))
      : Promise.resolve(`service on ${port}`)
  )

const connect = (name: string) =>
  AsyncIO.fromIO(readSetting(name))
    .bind((raw) =>
      AsyncIO.fromExcept(
        Except.fromEither(parsePort(raw).mapLeft((m) => new Error(m))).tap(
          (port) => console.log(`${name}: using port ${port}`)
        )
      )
    )
    .bind(lookupService)
    .attempt() // AsyncIO<Except<string>>: run() never rejects
    .map((result) =>
      result.fold(
        (e) => `${name}: failed, ${e.message}`,
        (service) => `${name}: connected to ${service}`
      )
    )

for (const name of ['api', 'admin', 'legacy']) {
  console.log(await connect(name).run())
}

// The same pipeline ending in an Either instead of a message: map the Except
// before run(), so the whole chain is built first and awaited once.
const connectResult = (name: string): AsyncIO<Either<string, string>> =>
  AsyncIO.fromIO(readSetting(name))
    .bind((raw) =>
      AsyncIO.fromExcept(
        Except.fromEither(parsePort(raw).mapLeft((m) => new Error(m)))
      )
    )
    .bind(lookupService)
    .attempt()
    .map((result) => result.toEither().mapLeft((e) => e.message))

const legacy: Either<string, string> = await connectResult('legacy').run()
console.log(
  legacy.fold(
    (e) => `legacy: Left(${e})`,
    (service) => `legacy: Right(${service})`
  )
)

// The README's version of the same shape, on its own.
const fetchUser = AsyncIO.from((): Promise<string> =>
  Promise.reject(new Error('offline'))
)

const user: Either<string, string> = await fetchUser
  .attempt()
  .map((result) => result.toEither().mapLeft((e) => e.message))
  .run() // Left('offline')
console.log(
  user.fold(
    (e) => `user: Left(${e})`,
    (name) => `user: Right(${name})`
  )
)
