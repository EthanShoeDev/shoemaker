---
'shoemaker': patch
---

Preview builds: every push to `main` and every pull request now publishes
installable builds of every `shoemaker-*` package to
`https://shoemaker-pkg.ethanshoe.dev`, so a repo can try a change before it is
released. Pin each package's content URL in the root `overrides`, all from one
tag; the README's "Preview builds" section shows how. Nothing changes in npm
releases or in what `sync` writes.
