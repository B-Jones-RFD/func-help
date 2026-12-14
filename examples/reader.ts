import { Reader } from '@b-jones-rfd/func-help'

// Reader: a computation that needs an environment, supplied once at run(env).
// The same program runs against a production and a test environment.

type Env = { baseUrl: string; log: (msg: string) => void }

const url = (path: string) => Reader.asks((env: Env) => `${env.baseUrl}${path}`)

// Needs only part of the environment; it still fits in a block over Env.
const logLine = (msg: string) =>
  Reader.asks((env: { log: (msg: string) => void }) => env.log(msg))

const program = Reader.do(function* () {
  const users = yield* url('/users')
  yield* logLine(`GET ${users}`)
  const orders = yield* url('/orders')
  yield* logLine(`GET ${orders}`)
  const env = yield* Reader.ask<Env>() // names the whole environment
  return `${[users, orders].length} requests to ${env.baseUrl}`
}) // Reader<Env, string>

// Built once, run twice.

const production: Env = {
  baseUrl: 'https://api.example.com',
  log: (msg) => console.log(`[prod] ${msg}`),
}
console.log(program.run(production))

const lines: string[] = []
const test: Env = {
  baseUrl: 'http://localhost:3000',
  log: (msg) => lines.push(msg),
}
console.log(program.run(test))
console.log(`test log: ${lines.join('; ')}`)

// local changes the environment for one step only.

const staging = Reader.do(function* () {
  const first = yield* url('/health').local((env) => ({
    ...env,
    baseUrl: 'https://staging.example.com',
  }))
  const second = yield* url('/health')
  return `${first} then ${second}`
})
console.log(staging.run(production))

// local with a different outer environment: a handler that needs a request
// id runs with the base environment, the id added for one request only.
// Annotating f's parameter is what turns the Reader<RequestEnv, …> into a
// Reader<Env, …>.

type RequestEnv = Env & { requestId: string }

const handle = Reader.asks((env: RequestEnv) =>
  env.log(`[${env.requestId}] GET ${env.baseUrl}/users`)
)

const forRequest = (requestId: string) =>
  handle.local((env: Env) => ({ ...env, requestId })) // Reader<Env, void>

forRequest('r-1').run(production)
forRequest('r-2').run(production)
