import { describe, it, expect } from 'vitest'
import { Do, State } from '../src/index.js'

describe('State.of', () => {
  it('works when called detached from the class', () => {
    const of = State.of
    expect(of<number, number>(1).run(0)).toStrictEqual([1, 0])
  })

  it('can be passed to Do.with to build a block that runs', () => {
    const DoState = Do.with(State.of)
    const program = DoState(function* () {
      const a: number = yield State.of<number, number>(1)
      yield State.modify<number>((n) => n + a)
      const s: number = yield State.get<number>()
      return a + s
    }) as State<number, number>
    expect(program.run(10)).toStrictEqual([12, 11])
  })
})
