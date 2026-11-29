# @b-jones-rfd/func-help

## 0.4.0

### Minor Changes

- 9cd9911: Publish as an ES module only, and require Node 22.12 or later.

  - **ESM only:** the CommonJS build and the `module` field are gone. The package is `"type": "module"` with an `exports` map. On Node 22.12 and later, CommonJS code can still `require()` it.
  - **Node 22.12 or later:** `engines.node` is now `>=22.12.0`. CI tests 22.12.0 and the latest 22, 24 and 26.
  - **Browsers:** the test suite now also runs in Chromium and WebKit, and browsers with Baseline Widely available features are supported.
  - **Types:** the published declarations are checked against the oldest TypeScript in the two-year support window (5.8 today).
  - **Provenance:** releases are published from GitHub Actions with npm provenance.

## 0.3.1

### Patch Changes

- ab1e7ce: Update deployment config

## 0.3.0

### Minor Changes

- f0ecf47: Added AsyncIO monad

## 0.2.1

### Patch Changes

- 7e2c0cd: Add AsyncIO monad

## 0.2.0

### Minor Changes

- c536156: Added Except monad

## 0.1.1

### Patch Changes

- 0644223: Fix test error

## 0.1.0

### Minor Changes

- c3e8bf7: Initial implementation

## 0.0.1

### Patch Changes

- ca43bdf: Publish to NPM
