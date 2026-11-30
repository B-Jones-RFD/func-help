import { describe, it, expect } from 'vitest'
import {
  AsyncIO,
  Either,
  Except,
  IO,
  Reader,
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
  ['Reader', Reader.of<number, number>(1)],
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

  it('has [Symbol.iterator] on the prototype, not as an own property', () => {
    expect(typeof Object.getPrototypeOf(instance)[Symbol.iterator]).toBe(
      'function'
    )
    expect(Object.hasOwn(instance, Symbol.iterator)).toBe(false)
  })

  it('yields itself once, then returns the value it is resumed with', () => {
    const iterator = (instance as Iterable<unknown>)[Symbol.iterator]()
    const first = iterator.next()
    expect(first.done).toBe(false)
    expect(first.value).toBe(instance)
    const second = iterator.next(5)
    expect(second.done).toBe(true)
    expect(second.value).toBe(5)
  })

  it('spreads to a one-element array holding the instance', () => {
    const spread = [...(instance as Iterable<unknown>)]
    expect(spread).toHaveLength(1)
    expect(spread[0]).toBe(instance)
  })
})

describe('State', () => {
  it('has no static return', () => {
    expect('return' in State).toBe(false)
  })
})
