import { Either, IO } from '@b-jones-rfd/func-help'

const parseNumber = (s: string): Either<string, number> => {
  const n = Number.parseFloat(s)
  return Number.isNaN(n)
    ? Either.left(`'${s}' is not a number`)
    : Either.right(n)
}

const reciprocal = (n: number): Either<string, number> =>
  n === 0 ? Either.left('division by zero') : Either.right(1 / n)

const describe = (input: string): string =>
  parseNumber(input)
    .flatMap(reciprocal)
    .fold(
      (err) => `Error: ${err}`,
      (value) => `Reciprocal is ${value}`
    )

const program: IO<void> = IO.from(() => describe('10'))
  .tap((message) => console.log(message))
  .flatMap(() => IO.from(() => console.log(describe('abc'))))

program.run()
