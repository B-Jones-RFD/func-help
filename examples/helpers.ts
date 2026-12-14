import { AsyncIO, Either, Except, IO, type Unit } from '@b-jones-rfd/func-help'

// The small helpers, each replacing glue an app would otherwise write by hand:
// IO.fromExcept, AsyncIO.failed (and IO.failed), join, as and asUnit.

// IO.fromExcept: a synchronous step that may fail, without a throw in map.
// Its failure throws the Error itself from run(), so attempt gets it back.
const rows: string[] = []
const commit = (ok: boolean): IO<number> =>
  IO.from(() => {
    rows.push(ok ? 'COMMIT' : 'ROLLBACK')
    return ok ? Except.ok(rows.length) : Except.failed(new Error('rolled back'))
  }).bind(IO.fromExcept)

for (const ok of [true, false]) {
  const result = commit(ok).attempt().run()
  console.log(
    result.fold(
      (e) => `transaction: ${e.message}`,
      (n) => `transaction: committed, ${n} rows`
    )
  )
}

// AsyncIO.failed: stop an AsyncIO.do block with an Error. Nothing rejects until
// run(), and later steps don't run.
const loadHistory = (id: string) =>
  AsyncIO.do(function* () {
    if (id === '') yield* AsyncIO.failed(new Error('no history id'))
    const entries = yield* AsyncIO.from(() => Promise.resolve(['a', 'b']))
    return `${id}: ${entries.length} entries`
  })

for (const id of ['h1', '']) {
  const result = await loadHistory(id).attempt().run()
  console.log(
    result.fold(
      (e) => `history: ${e.message}`,
      (text) => `history: ${text}`
    )
  )
}

// Either.join: flatten a result that holds a result, in place of
// .bind((inner) => inner).
type AppError = { code: string }
const execute = (cmd: string): Either<AppError, Either<AppError, string>> =>
  cmd === ''
    ? Either.left({ code: 'empty' })
    : Either.right(
        cmd === 'undo'
          ? Either.left({ code: 'nothing to undo' })
          : Either.right(`ran ${cmd}`)
      )

for (const cmd of ['save', 'undo', '']) {
  console.log(
    Either.join(execute(cmd)).fold(
      (e) => `execute: failed, ${e.code}`,
      (text) => `execute: ${text}`
    )
  )
}

// as: replace a success value, widening its type with an explicit argument,
// in place of .map((): Change | undefined => change).
type Change = { id: number; label: string }
const change: Change = { id: 7, label: 'rename' }
const applied = Either.right<string, AppError>('applied')
const lastChange: Either<AppError, Change | undefined> = applied.as<
  Change | undefined
>(change)
console.log(
  'as:',
  lastChange.fold(
    () => 'none',
    (c) => c?.label ?? 'none'
  )
)

// asUnit: keep the effect, drop its value, in place of .map(() => undefined).
const log = (msg: string): IO<Unit> => IO.from(() => rows.push(msg)).asUnit()
log('asUnit: logged').run()
console.log(rows.at(-1))
