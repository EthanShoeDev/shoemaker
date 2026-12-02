---
'shoemaker': patch
'shoemaker-oxlint-config': patch
'shoemaker-oxfmt-config': patch
'shoemaker-knip-config': patch
---

`tmp/` stays out of every check. The root `tsconfig.json` excludes `tmp`,
`dist` and `coverage`: `tsc` doesn't read `.gitignore`, so the root
`typecheck` was type-checking clones left in `tmp/`. oxlint, oxfmt, knip and
jscpd now ignore `**/tmp/**` explicitly instead of only through `.gitignore`.
`shoemaker sync` rewrites `tsconfig.json` and `.jscpd.json`.
