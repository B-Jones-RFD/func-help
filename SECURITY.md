# Security Policy

This package is a library of types and functions. Security reports are
taken seriously.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
| 0.x     | No        |

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Use GitHub's private vulnerability reporting:
<https://github.com/B-Jones-RFD/func-help/security/advisories/new>.

Include what you found, how to reproduce it, and the version affected. You
should hear back within a week. If the report is confirmed, a fix will be
released as a patch and a GitHub Security Advisory published once it is
available.

## Scope notes

- The package handles no credentials and performs no I/O itself.
- Effects it runs on your behalf (the computations wrapped in `IO` and
  `AsyncIO`, run when you call `run()`, and the functions passed to
  `Either.tryCatch` and `Except.tryCatch`) are your code; the package only
  composes and runs them.
- Browsers with Baseline Widely available features are in scope.
