---
'shoemaker-oxlint-plugins': patch
---

On Windows, `no-cross-package-relative-imports` no longer reports every `../`
import in the editor. The language server spells paths `c:/a/b`, which the rule
took for another package.

Existing repos: if you patch this rule yourself, drop the patch when you
update.
