---
'shoemaker': patch
---

`doctor` reports a secret in an MCP config that git tracks, even when
`.gitignore` names the file. An untracked, ignored file still passes.

JSONC files are now read as JSONC: comments and trailing commas are fine, but
JSON5 syntax such as single quotes or unquoted keys is an error.

Existing repos: if `doctor` now names a config, move the token out of it,
replace the token, and run `git rm --cached` on the file if it should stay
local.
