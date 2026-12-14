import { AsyncIO, Either, Except } from '@b-jones-rfd/func-help'

// Combining many values into one: traverse and sequence for each type,
// Either.sequenceAll to collect every failure, and mapConcurrently and
// concurrently to run async work at the same time.

// Either.traverse: validate a list; the first bad entry stops it.

const parsePort = (s: string): Either<string, number> => {
  const n = Number(s)
  return Number.isInteger(n) && n > 0 && n < 65536
    ? Either.right(n)
    : Either.left(`'${s}' is not a port`)
}

const describePorts = (ports: string[]): string =>
  Either.traverse(ports, parsePort).fold(
    (err) => `Error: ${err}`,
    (ns) => `Ports: ${ns.join(', ')}`
  )

console.log(describePorts(['80', '443', '8080']))
console.log(describePorts(['80', 'http', 'x']))

// Either.sequenceAll: validate a form's independent fields and report every
// error, not only the first.

type FieldError = { field: string; message: string }

const checkName = (s: string): Either<FieldError, string> =>
  s.trim()
    ? Either.right(s.trim())
    : Either.left({ field: 'name', message: 'is required' })
const checkAge = (s: string): Either<FieldError, number> => {
  const n = Number(s)
  return Number.isInteger(n) && n >= 0
    ? Either.right(n)
    : Either.left({ field: 'age', message: `'${s}' is not an age` })
}
const checkEmail = (s: string): Either<FieldError, string> =>
  s.includes('@')
    ? Either.right(s)
    : Either.left({ field: 'email', message: 'needs an @' })

const submit = (name: string, age: string, email: string): string =>
  Either.sequenceAll([checkName(name), checkAge(age), checkEmail(email)])
    .bimap(
      (errors) => errors.map((e) => `${e.field} ${e.message}`).join('; '),
      ([n, a, e]) => ({ name: n, age: a, email: e }) // n: string, a: number, e: string
    )
    .fold(
      (err) => `Errors: ${err}`,
      (form) => `Saved ${form.name} (${form.age}), ${form.email}`
    )

console.log(submit('Ada', '36', 'ada@example.com'))
console.log(submit('', '36', 'ada'))

// Except.sequence: a tuple of differently typed results stays a tuple.

const port = Except.fromEither(parsePort('8080').mapLeft((m) => new Error(m)))
const host = Except.ok('localhost')

const address = Except.sequence([host, port]).fold(
  (e) => `Error: ${e.message}`,
  ([h, p]) => `Address: ${h}:${p}` // h: string, p: number
)
console.log(address)

// AsyncIO.traverse runs one after another; mapConcurrently runs them all at
// once. Results keep input order either way.

const delays = [30, 10, 20]
const total = delays.reduce((a, b) => a + b, 0)

const lookup = (ms: number, i: number): AsyncIO<string> =>
  AsyncIO.from(
    () =>
      new Promise<string>((resolve) => {
        setTimeout(() => resolve(`lookup ${i} (${ms} ms)`), ms)
      })
  )

const timed = async (label: string, io: AsyncIO<string[]>) => {
  const start = Date.now()
  const results = await io.run()
  const elapsed = Date.now() - start
  const took = elapsed >= total ? 'the sum of the delays' : 'about the longest'
  console.log(`${label}: ${results.join(', ')}; took ${took}`)
}

await timed('traverse', AsyncIO.traverse(delays, lookup))
await timed('mapConcurrently', AsyncIO.mapConcurrently(delays, lookup))

// AsyncIO.concurrently: two differently typed loads at once, as a tuple.

const loadUser = AsyncIO.from(() => Promise.resolve({ name: 'Ada' }))
const loadTheme = AsyncIO.from(() => Promise.resolve('dark'))

const [user, theme] = await AsyncIO.concurrently([loadUser, loadTheme]).run()
console.log(`${user.name} prefers the ${theme} theme`)
