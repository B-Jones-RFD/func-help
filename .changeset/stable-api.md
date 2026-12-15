---
'@b-jones-rfd/func-help': major
---

**1.0: the API is stable.** Nothing is added or removed since 0.9.0, and no code changes.

- **Stability:** from 1.0, anything removed or changed is first deprecated in a minor release that names the major removing it.
- **Docs:** the API reference now gives the Haskell counterpart of nearly every member, or says there is none, and the README's API tables name more of them. The README no longer says `State` and `Reader` have `traverse` and `sequence`, and says when `State.of` needs its state type named.
- **Support:** 1.x is supported; 0.x is not.

**Breaking changes**

- None since 0.9.0. From 0.8.0 or earlier, follow [Migrating to 1.0](https://github.com/B-Jones-RFD/func-help#migrating-to-10) in the README.
