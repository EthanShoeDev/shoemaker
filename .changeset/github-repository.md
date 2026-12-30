---
'shoemaker': patch
---

The changesets config and the Android release README name the repository in
`infra.ci.repository` when it is on GitHub. They always named
`EthanShoeDev/<name>`.

Existing repos: sync does not rewrite either file. If your repository is
elsewhere:

1. Set `repo` under `changelog` in `.changeset/config.json` to it.
2. Correct the Obtainium link in the app's `README.md`.
