/**
 * Type-checks the built package as a caller on the oldest supported TypeScript
 * would see it (pnpm run check:types-floor, after pnpm run build). Use every
 * export at least once, so each published declaration is checked.
 */
import {
  AsyncIO,
  Do,
  Either,
  Except,
  IO,
  Reader,
  State,
  type AsyncEffect,
  type Effect,
  type Monad,
  type StatePair,
  type Unit,
} from '@b-jones-rfd/func-help'

// Types
export const unit: Unit = undefined
export const effect: Effect<number> = () => 1
export const asyncEffect: AsyncEffect<number> = () => Promise.resolve(1)
export const pair: StatePair<number, string> = ['value', 0]
export const ofIO: <T>(value: T) => Monad<T> = IO.of
export const ofEither: <T>(value: T) => Monad<T> = Either.of
export const ofReader: <T>(value: T) => Monad<T> = Reader.of

// AsyncIO
export const asyncIO: AsyncIO<number> = AsyncIO.of(1)
export const asyncIOFrom: AsyncIO<number> = AsyncIO.from(asyncEffect)
export const asyncIOChain: AsyncIO<string> = asyncIO
  .map((n: number): number => n + 1)
  .bind((n: number): AsyncIO<string> => AsyncIO.of(String(n)))
  .tap((s: string): void => {
    void s
  })
export const asyncIORun: () => Promise<string> = () => asyncIOChain.run()

// Either
export const either: Either<string, number> = Either.right(1)
export const eitherLeft: Either<string, number> = Either.left('error')
export const eitherOf: Either<never, number> = Either.of(1)
export const eitherNullable: Either<string, number> = Either.fromNullable(
  null as number | null,
  (): string => 'missing'
)
export const eitherTry: Either<Error, number> = Either.tryCatch(
  effect,
  (e: unknown): Error => new Error(String(e))
)
const eitherTryUnknownInferred = Either.tryCatch(effect)
export const eitherTryUnknownIsExact: Equal<
  typeof eitherTryUnknownInferred,
  Either<unknown, number>
> = true
export const eitherTryNamed: Either<Error, number> = Either.tryCatch<
  Error,
  number
>(effect, (e: unknown): Error => new Error(String(e)))
export const eitherChain: Either<string, string> = either
  .map((n: number): number => n * 2)
  .bind((n: number): Either<string, string> => Either.right(String(n)))
export const eitherIsLeft: boolean = either.isLeft()
export const eitherIsRight: boolean = either.isRight()
export const eitherFold: string = either.fold(
  (l: string): string => l,
  (r: number): string => String(r)
)
export const eitherOrElse: number = eitherLeft.getOrElse(
  (l: string): number => l.length
)
export const eitherSwap: Either<number, string> = either.swap()
export const eitherMatch: string | number = either.match({
  left: (l: string): string => l,
  right: (r: number): number => r,
})
const eitherMatchInferred = either.match({
  left: (l) => l,
  right: (r) => r,
})
export const eitherMatchIsExact: Equal<
  typeof eitherMatchInferred,
  string | number
> = true
export const eitherMatchNamed: string = either.match<string>({
  left: (l) => l,
  right: (r) => String(r),
})

// Except
export const except: Except<number> = Except.ok(1)
export const exceptFailed: Except<number> = Except.failed(new Error('failed'))
export const exceptOf: Except<number> = Except.of(1)
export const exceptNullable: Except<number> = Except.fromNullable(
  undefined as number | undefined,
  (): Error => new Error('missing')
)
export const exceptTry: Except<number> = Except.tryCatch(
  effect,
  (e: unknown): Error => new Error(String(e))
)
export const exceptChain: Except<string> = except
  .map((n: number): number => n + 1)
  .bind((n: number): Except<string> => Except.ok(String(n)))
export const exceptIsFailed: boolean = except.isFailed()
export const exceptIsOk: boolean = except.isOk()
export const exceptFold: string = except.fold(
  (e: Error): string => e.message,
  (a: number): string => String(a)
)
export const exceptMatch: string = except.match({
  failed: (e: Error): string => e.message,
  ok: (a: number): string => String(a),
})
const exceptMatchInferred = except.match({
  failed: (e) => e.message,
  ok: (a) => a,
})
export const exceptMatchIsExact: Equal<
  typeof exceptMatchInferred,
  string | number
> = true
export const exceptMatchNamed: string = except.match<string>({
  failed: (e) => e.message,
  ok: (a) => String(a),
})
export const exceptOrElse: number = exceptFailed.getOrElse((): number => 0)

// IO
export const io: IO<number> = IO.of(1)
export const ioFrom: IO<number> = IO.from(effect)
export const ioChain: IO<string> = io
  .map((n: number): number => n + 1)
  .bind((n: number): IO<string> => IO.of(String(n)))
  .tap((s: string): void => {
    void s
  })
export const ioRun: () => string = () => ioChain.run()

// State
export const state: State<number, string> = State.of<number, string>('a')
export const stateGet: State<number, number> = State.get<number>()
export const statePut: State<number, void> = State.put<number>(1)
export const stateModify: State<number, void> = State.modify<number>(
  (n: number): number => n + 1
)
export const stateGets: State<number, string> = State.gets<number, string>(
  (n: number): string => String(n)
)
export const stateChain: State<number, number> = stateModify
  .bind((): State<number, number> => stateGet)
  .map((n: number): number => n * 2)
export const stateRun: StatePair<number, number> = stateChain.run(0)
export const stateEval: number = stateChain.eval(0)
export const stateExec: number = stateChain.exec(0)
export const stateFn = (state: number): StatePair<number, number> =>
  stateChain.run(state)

// Do
export const doRun: Monad<number> = Do.run(ofIO, function* () {
  const a: number = yield IO.of(1)
  const b: number = yield IO.of(2)
  return a + b
})
export const doIO: <A>(gen: () => Generator<Monad<any>, A, any>) => Monad<A> =
  Do.with(ofIO)
export const doWith: Monad<string> = doIO(function* () {
  const s: string = yield IO.of('a')
  return s
})

// A caller's own monad: Monad<T> asks for map and bind, nothing else.
export class Box<T> {
  constructor(readonly value: T) {}
  static of<T>(value: T): Box<T> {
    return new Box(value)
  }
  map<U>(f: (t: T) => U): Box<U> {
    return new Box(f(this.value))
  }
  bind<U>(f: (t: T) => Box<U>): Box<U> {
    return f(this.value)
  }
}
export const boxMonad: Monad<number> = Box.of(1)
export const doBox: Monad<number> = Do.run(Box.of, function* () {
  const n: number = yield Box.of(1)
  return n + 1
})

// Typed do notation: bindings are left unannotated, so the oldest supported
// TypeScript has to infer them. Equal checks an inferred type exactly, where
// an annotation would only check assignability.
type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
    ? true
    : false

export class HostError extends Error {
  readonly kind = 'host'
}
const parsePort = (s: string): Either<string, number> => Either.right(Number(s))
const lookupHost = (port: number): Either<HostError, string> =>
  Either.right(`host-${port}`)

const eitherDoInferred = Either.do(function* () {
  const port = yield* parsePort('80')
  const portIsNumber: Equal<typeof port, number> = true
  void portIsNumber
  const host = yield* lookupHost(port)
  return `${host}:${port}`
})
export const eitherDoIsExact: Equal<
  typeof eitherDoInferred,
  Either<string | HostError, string>
> = true
export const eitherDo: Either<string | HostError, string> = eitherDoInferred

export const exceptDo: Except<number> = Except.do(function* () {
  const a = yield* Except.ok(1)
  return a + 1
})

export const ioDo: IO<number> = IO.do(function* () {
  const a = yield* IO.of(1)
  const aIsNumber: Equal<typeof a, number> = true
  void aIsNumber
  const b = yield* IO.from((): number => 2)
  return a + b
})

export const asyncIODo: AsyncIO<string> = AsyncIO.do(function* () {
  const n = yield* AsyncIO.of(1)
  return String(n)
})

export const stateDo: State<number, string> = State.do(function* () {
  yield* State.modify<number>((n: number): number => n + 1)
  const count = yield* State.get<number>()
  return `count: ${count}`
})

export const doRunYieldStar: Monad<number> = Do.run(ofIO, function* () {
  const a = yield* IO.of(1)
  return a + 1
})

// Error helpers and conversions. Equal checks the inferred types of mapLeft,
// catchError and attempt exactly.
const mapLeftInferred = either.mapLeft((l: string): Error => new Error(l))
export const eitherMapLeftIsExact: Equal<
  typeof mapLeftInferred,
  Either<Error, number>
> = true
export const eitherMapLeft: Either<Error, number> = mapLeftInferred
export const eitherBimap: Either<number, string> = either.bimap(
  (l: string): number => l.length,
  (r: number): string => String(r)
)
const catchErrorInferred = eitherLeft.catchError(
  (l: string): Either<Error, number> => Either.left(new Error(l))
)
export const eitherCatchIsExact: Equal<
  typeof catchErrorInferred,
  Either<Error, number>
> = true
export const eitherCatch: Either<Error, number> = catchErrorInferred
export const eitherTap: Either<string, number> = either.tap(
  (r: number): void => {
    void r
  }
)

export const exceptMapError: Except<number> = exceptFailed.mapError(
  (e: Error): Error => new Error(e.message)
)
export const exceptCatch: Except<number> = exceptFailed.catchError(
  (): Except<number> => Except.ok(0)
)
export const exceptTap: Except<number> = except.tap((n: number): void => {
  void n
})
export const exceptFromEither: Except<number> = Except.fromEither(
  Either.right<Error, number>(1)
)
export const exceptToEither: Either<Error, number> = except.toEither()

const ioAttemptInferred = io.attempt()
export const ioAttemptIsExact: Equal<
  typeof ioAttemptInferred,
  IO<Except<number>>
> = true
export const ioAttempt: IO<Except<number>> = ioAttemptInferred

export const asyncIOFromIO: AsyncIO<number> = AsyncIO.fromIO(io)
export const asyncIOFromExcept: AsyncIO<number> = AsyncIO.fromExcept(except)
const asyncIOAttemptInferred = asyncIO.attempt()
export const asyncIOAttemptIsExact: Equal<
  typeof asyncIOAttemptInferred,
  AsyncIO<Except<number>>
> = true
export const asyncIOAttempt: AsyncIO<Except<number>> = asyncIOAttemptInferred

// Many values. Equal checks the tuple results exactly, with and without
// as const, so 5.8's const type parameter inference is checked.
const eitherTraverseInferred = Either.traverse(['80'], parsePort)
export const eitherTraverseIsExact: Equal<
  typeof eitherTraverseInferred,
  Either<string, number[]>
> = true
export const eitherTraverse: Either<string, number[]> = eitherTraverseInferred
const eitherSequenceInferred = Either.sequence([
  parsePort('80'),
  lookupHost(80),
])
export const eitherSequenceIsExact: Equal<
  typeof eitherSequenceInferred,
  Either<string | HostError, [number, string]>
> = true
const eitherSequenceConstInferred = Either.sequence([
  parsePort('80'),
  lookupHost(80),
] as const)
export const eitherSequenceConstIsExact: Equal<
  typeof eitherSequenceConstInferred,
  Either<string | HostError, [number, string]>
> = true
export const eitherSequence: Either<string | HostError, [number, string]> =
  eitherSequenceInferred
const eitherList: Either<string, number>[] = [either, eitherLeft]
export const eitherSequenceArray: Either<string, number[]> =
  Either.sequence(eitherList)
export const eitherSequenceLeftDeclared: Either<string, [number, string]> =
  Either.sequence([Either.right(1), Either.left('failed')])
export const eitherSequenceRightsDeclared: Either<string, [number, string]> =
  Either.sequence([Either.right(1), Either.right('a')])
declare const eitherOptional: [
  Either<string, number>,
  Either<HostError, string>?,
]
const eitherSequenceOptionalInferred = Either.sequence(eitherOptional)
export const eitherSequenceOptionalIsExact: Equal<
  typeof eitherSequenceOptionalInferred,
  Either<string | HostError, [number, string?]>
> = true
const eitherSequenceAllInferred = Either.sequenceAll([
  parsePort('80'),
  lookupHost(80),
])
export const eitherSequenceAllIsExact: Equal<
  typeof eitherSequenceAllInferred,
  Either<(string | HostError)[], [number, string]>
> = true
const eitherSequenceAllConstInferred = Either.sequenceAll([
  parsePort('80'),
  lookupHost(80),
] as const)
export const eitherSequenceAllConstIsExact: Equal<
  typeof eitherSequenceAllConstInferred,
  Either<(string | HostError)[], [number, string]>
> = true
export const eitherSequenceAll: Either<
  (string | HostError)[],
  [number, string]
> = eitherSequenceAllInferred
const eitherSequenceAllArrayInferred = Either.sequenceAll(eitherList)
export const eitherSequenceAllArrayIsExact: Equal<
  typeof eitherSequenceAllArrayInferred,
  Either<string[], number[]>
> = true
export const eitherSequenceAllLeftDeclared: Either<string[], [number, string]> =
  Either.sequenceAll([Either.right(1), Either.left('failed')])
const eitherSequenceAllOptionalInferred = Either.sequenceAll(eitherOptional)
export const eitherSequenceAllOptionalIsExact: Equal<
  typeof eitherSequenceAllOptionalInferred,
  Either<(string | HostError)[], [number, string?]>
> = true

export const exceptTraverse: Except<number[]> = Except.traverse(
  [1, 2],
  (n: number): Except<number> => Except.ok(n)
)
export const exceptSequence: Except<[number, string]> = Except.sequence([
  except,
  Except.ok('a'),
])
export const exceptSequenceFailedDeclared: Except<[number, string]> =
  Except.sequence([Except.ok(1), Except.failed(new Error('failed'))])
type Greeter = { name: string; greet(): string }
export const exceptSequenceMethodNamed: Except<Greeter[]> = Except.sequence([
  Except.ok<Greeter>({
    name: 'Ada',
    greet() {
      return this.name
    },
  }),
])
declare const exceptOptional: [Except<number>, Except<string>?]
const exceptSequenceOptionalInferred = Except.sequence(exceptOptional)
export const exceptSequenceOptionalIsExact: Equal<
  typeof exceptSequenceOptionalInferred,
  Except<[number, string?]>
> = true

export const ioTraverse: IO<number[]> = IO.traverse(
  [1, 2],
  (n: number): IO<number> => IO.of(n)
)
export const ioSequence: IO<[number, string]> = IO.sequence([io, IO.of('a')])
const ioSequenceFailedInferred = IO.sequence([
  io,
  IO.failed(new Error('failed')),
])
export const ioSequenceFailedIsExact: Equal<
  typeof ioSequenceFailedInferred,
  IO<[number, never]>
> = true
export const ioSequenceFailedDeclared: IO<[number, string]> = IO.sequence([
  io,
  IO.failed(new Error('failed')),
])

export const asyncIOTraverse: AsyncIO<number[]> = AsyncIO.traverse(
  [1, 2],
  (n: number): AsyncIO<number> => AsyncIO.of(n)
)
export const asyncIOSequence: AsyncIO<[number, string]> = AsyncIO.sequence([
  asyncIO,
  AsyncIO.of('a'),
])
const mapConcurrentlyInferred = AsyncIO.mapConcurrently(
  [1, 2],
  (n: number): AsyncIO<number> => AsyncIO.of(n)
)
export const asyncIOMapConcurrentlyIsExact: Equal<
  typeof mapConcurrentlyInferred,
  AsyncIO<number[]>
> = true
export const asyncIOMapConcurrently: AsyncIO<number[]> = mapConcurrentlyInferred
const concurrentlyInferred = AsyncIO.concurrently([asyncIO, AsyncIO.of('a')])
export const asyncIOConcurrentlyIsExact: Equal<
  typeof concurrentlyInferred,
  AsyncIO<[number, string]>
> = true
export const asyncIOConcurrently: AsyncIO<[number, string]> =
  concurrentlyInferred
const asyncIOSequenceFailedInferred = AsyncIO.sequence([
  asyncIO,
  AsyncIO.failed(new Error('failed')),
])
export const asyncIOSequenceFailedIsExact: Equal<
  typeof asyncIOSequenceFailedInferred,
  AsyncIO<[number, never]>
> = true
export const asyncIOSequenceFailedDeclared: AsyncIO<[number, string]> =
  AsyncIO.sequence([asyncIO, AsyncIO.failed(new Error('failed'))])
const asyncIOConcurrentlyFailedInferred = AsyncIO.concurrently([
  asyncIO,
  AsyncIO.failed(new Error('failed')),
])
export const asyncIOConcurrentlyFailedIsExact: Equal<
  typeof asyncIOConcurrentlyFailedInferred,
  AsyncIO<[number, never]>
> = true
export const asyncIOConcurrentlyFailedDeclared: AsyncIO<[number, string]> =
  AsyncIO.concurrently([asyncIO, AsyncIO.failed(new Error('failed'))])

// Reader. readerNarrow checks contravariance in the environment on 5.8, and
// Equal checks that Reader.do infers the most specific environment yielded.
type FloorEnv = { baseUrl: string; log: (msg: string) => void }
export const reader: Reader<FloorEnv, number> = Reader.of<FloorEnv, number>(1)
export const readerAsk: Reader<FloorEnv, FloorEnv> = Reader.ask<FloorEnv>()
export const readerAsks: Reader<FloorEnv, string> = Reader.asks(
  (env: FloorEnv): string => env.baseUrl
)
export const readerChain: Reader<FloorEnv, string> = readerAsks
  .map((u: string): number => u.length)
  .bind((n: number): Reader<FloorEnv, string> =>
    Reader.asks((env: FloorEnv): string => `${env.baseUrl}#${n}`)
  )
export const readerLocal: Reader<FloorEnv, string> = readerAsks.local(
  (env: FloorEnv): FloorEnv => ({ ...env, baseUrl: 'local' })
)
export const readerRun: string = readerChain.run({
  baseUrl: 'https://api.test',
  log: (): void => {},
})
const logOnly = (msg: string): Reader<{ log: (msg: string) => void }, void> =>
  Reader.asks((env: { log: (msg: string) => void }): void => env.log(msg))
export const readerNarrow: Reader<FloorEnv, void> = logOnly('hi')

const readerDoInferred = Reader.do(function* () {
  yield* logOnly('start')
  const env = yield* Reader.ask<FloorEnv>()
  return env.baseUrl
})
export const readerDoIsExact: Equal<
  typeof readerDoInferred,
  Reader<FloorEnv, string>
> = true
export const readerDo: Reader<FloorEnv, string> = readerDoInferred
export const readerDoAnnotated: Reader<FloorEnv, string> = Reader.do<
  FloorEnv,
  string
>(function* () {
  yield* logOnly('start')
  return yield* Reader.asks((env: { baseUrl: string }): string => env.baseUrl)
})

// Variance, as callers see it through the published declarations. Each
// directive marks an assignment that must not compile.
export const eitherWiden: Either<string, string> = Either.right<'e', 'a'>('a')
const eitherWide = Either.right<string, string>('a')
// @ts-expect-error the Right of an Either<string, string> may not be 'a'
export const eitherNarrowRight: Either<string, 'a'> = eitherWide
// @ts-expect-error the Left of an Either<string, string> may not be 'e'
export const eitherNarrowLeft: Either<'e', string> = eitherWide
export const exceptWiden: Except<string> = Except.ok<'a'>('a')
// @ts-expect-error an Except<string> may hold something other than 'a'
export const exceptNarrow: Except<'a'> = Except.ok<string>('a')
export const ioWiden: IO<string> = IO.of<'a'>('a')
// @ts-expect-error an IO<string> may produce something other than 'a'
export const ioNarrow: IO<'a'> = IO.of<string>('a')
export const stateWidenValue: State<number, string> = State.of<number, 'a'>('a')
// @ts-expect-error a State<number, string> may produce something other than 'a'
export const stateNarrowValue: State<number, 'a'> = State.of<number, string>(
  'a'
)
// @ts-expect-error a State<'a', …> can't take any string as its state
export const stateWidenState: State<string, number> = State.of<'a', number>(1)
// @ts-expect-error a State<string, …> may leave a state other than 'a'
export const stateNarrowState: State<'a', number> = State.of<string, number>(1)
export const readerWidenValue: Reader<FloorEnv, string> = Reader.of<
  FloorEnv,
  'a'
>('a')
// @ts-expect-error a Reader<FloorEnv, string> may produce something other than 'a'
export const readerNarrowValue: Reader<FloorEnv, 'a'> = Reader.of<
  FloorEnv,
  string
>('a')
// @ts-expect-error a Reader<FloorEnv, …> needs more than { log } supplies
export const readerWidenEnv: Reader<{ log: (msg: string) => void }, FloorEnv> =
  Reader.ask<FloorEnv>()
export const asyncIOWiden: AsyncIO<string> = AsyncIO.of<'a'>('a')
// @ts-expect-error an AsyncIO<string> may resolve to something other than 'a'
export const asyncIONarrow: AsyncIO<'a'> = AsyncIO.of<string>('a')

// Small helpers: IO.fromExcept, IO.failed and AsyncIO.failed, join on every
// type, and as/asUnit. Equal checks each inferred type exactly.
const ioFromExceptInferred = IO.fromExcept(except)
export const ioFromExceptIsExact: Equal<
  typeof ioFromExceptInferred,
  IO<number>
> = true
const ioFailedInferred = IO.failed(new Error('failed'))
export const ioFailedIsExact: Equal<typeof ioFailedInferred, IO<never>> = true
export const ioFailed: IO<number> = ioFailedInferred
const asyncIOFailedInferred = AsyncIO.failed(new Error('failed'))
export const asyncIOFailedIsExact: Equal<
  typeof asyncIOFailedInferred,
  AsyncIO<never>
> = true
export const asyncIOFailed: AsyncIO<number> = asyncIOFailedInferred

const eitherJoinInferred = Either.join(
  Either.right<string, Either<string, number>>(either)
)
export const eitherJoinIsExact: Equal<
  typeof eitherJoinInferred,
  Either<string, number>
> = true
declare const eitherMixedLefts: Either<string, Either<number, number>>
// @ts-expect-error join keeps one Left type: string and number don't mix
export const eitherJoinMixed = Either.join(eitherMixedLefts)
const exceptJoinInferred = Except.join(Except.ok(except))
export const exceptJoinIsExact: Equal<
  typeof exceptJoinInferred,
  Except<number>
> = true
const ioJoinInferred = IO.join(IO.of(io))
export const ioJoinIsExact: Equal<typeof ioJoinInferred, IO<number>> = true
const asyncIOJoinInferred = AsyncIO.join(AsyncIO.of(asyncIO))
export const asyncIOJoinIsExact: Equal<
  typeof asyncIOJoinInferred,
  AsyncIO<number>
> = true
const stateJoinInferred = State.join(
  State.of<number, State<number, number>>(stateGet)
)
export const stateJoinIsExact: Equal<
  typeof stateJoinInferred,
  State<number, number>
> = true
const readerJoinInferred = Reader.join(
  Reader.asks((env: FloorEnv): Reader<{ log: (msg: string) => void }, string> =>
    logOnly(env.baseUrl).as(env.baseUrl)
  )
)
export const readerJoinIsExact: Equal<
  typeof readerJoinInferred,
  Reader<FloorEnv, string>
> = true

const eitherAsInferred = either.as<string | undefined>('x')
export const eitherAsIsExact: Equal<
  typeof eitherAsInferred,
  Either<string, string | undefined>
> = true
const eitherAsUnitInferred = either.asUnit()
export const eitherAsUnitIsExact: Equal<
  typeof eitherAsUnitInferred,
  Either<string, Unit>
> = true
const exceptAsInferred = except.as('x')
export const exceptAsIsExact: Equal<
  typeof exceptAsInferred,
  Except<string>
> = true
const asyncIOAsInferred = asyncIO.as('x')
export const asyncIOAsIsExact: Equal<
  typeof asyncIOAsInferred,
  AsyncIO<string>
> = true
const stateAsInferred = state.as('x')
export const stateAsIsExact: Equal<
  typeof stateAsInferred,
  State<number, string>
> = true
const exceptAsUnitInferred = except.asUnit()
export const exceptAsUnitIsExact: Equal<
  typeof exceptAsUnitInferred,
  Except<Unit>
> = true
const ioAsUnitInferred = io.asUnit()
export const ioAsUnitIsExact: Equal<typeof ioAsUnitInferred, IO<Unit>> = true
const asyncIOAsUnitInferred = asyncIO.asUnit()
export const asyncIOAsUnitIsExact: Equal<
  typeof asyncIOAsUnitInferred,
  AsyncIO<Unit>
> = true
const stateAsUnitInferred = state.asUnit()
export const stateAsUnitIsExact: Equal<
  typeof stateAsUnitInferred,
  State<number, Unit>
> = true
const readerAsUnitInferred = reader.asUnit()
export const readerAsUnitIsExact: Equal<
  typeof readerAsUnitInferred,
  Reader<FloorEnv, Unit>
> = true

const ioDoAsInferred = IO.do(function* () {
  const v = yield* io.as('x')
  const vIsString: Equal<typeof v, string> = true
  void vIsString
  return v
})
export const ioDoAs: IO<string> = ioDoAsInferred
