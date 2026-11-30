import { describe, it, expect } from 'vitest'
import {
  AsyncIO,
  Either,
  Except,
  IO,
  State,
  StateT,
  type Monad,
} from '../src/index.js'

const ofEither = <T>(t: T): Monad<T> => Either.of(t)

const instances: ReadonlyArray<readonly [string, object]> = [
  ['Either', Either.of(1)],
  ['Except', Except.of(1)],
  ['IO', IO.of(1)],
  ['AsyncIO', AsyncIO.of(1)],
  ['State', State.of<number, number>(1)],
  ['StateT', StateT.of<number, number>(1, ofEither)],
]

describe.each(instances)('%s', (_name, instance) => {
  it('has bind on the prototype, not as an own property', () => {
    expect(typeof Object.getPrototypeOf(instance).bind).toBe('function')
    expect(Object.hasOwn(instance, 'bind')).toBe(false)
  })

  it('has no flatMap', () => {
    expect('flatMap' in instance).toBe(false)
  })
})

describe('State', () => {
  it('has no static return', () => {
    expect('return' in State).toBe(false)
  })
})
