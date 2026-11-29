---
'@b-jones-rfd/func-help': minor
---

Publish as an ES module only, and require Node 22.12 or later.

- **ESM only:** the CommonJS build and the `module` field are gone. The package is `"type": "module"` with an `exports` map. On Node 22.12 and later, CommonJS code can still `require()` it.
- **Node 22.12 or later:** `engines.node` is now `>=22.12.0`. CI tests 22.12.0 and the latest 22, 24 and 26.
- **Browsers:** the test suite now also runs in Chromium and WebKit, and browsers with Baseline Widely available features are supported.
- **Types:** the published declarations are checked against the oldest TypeScript in the two-year support window (5.8 today).
- **Provenance:** releases are published from GitHub Actions with npm provenance.
