---
'@b-jones-rfd/func-help': minor
---

Remove `IO.fromPromise` and `StateT` before 1.0, so 1.0 doesn't promise them. `State` stays.

**Breaking changes**

- **`IO.fromPromise` is removed.** Use `AsyncIO.from(thunk)` for async work, or `IO.from(thunk)` if you really want an `IO<Promise<A>>`.
- **`StateT` is removed.** Copy `src/monads/StateT.ts` from 0.6.x into your app, changing its `../types.js` and `../utils/Do.js` imports to `@b-jones-rfd/func-help`, or use `State` for the pure part and the wrapped monad for the effect. A typed `StateT` is planned after 1.0.
