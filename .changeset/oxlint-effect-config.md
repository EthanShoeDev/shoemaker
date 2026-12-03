---
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
---

Remove the `varlock` option, the `env-access/no-raw-env-access` rule, and its
plugin from `shoemaker-oxlint-plugins`. Enable `effecttsgo/process-env-in-effect`
at `error` so Effect code reads environment variables through `Config` while
code outside Effect (Vite, Expo, plain scripts) may read `process.env`. Delete
`varlock: true` from `oxlint.config.ts` if present.
