---
'shoemaker-alchemy': patch
---

Provision hosts over SSH from a stack, ahead of Alchemy's `alchemy/Ssh` ([alchemy-run/alchemy#1862](https://github.com/alchemy-run/alchemy/pull/1862)):

- **`shoemaker-alchemy/ssh`** exports `Provision`, `connect`, `make` (a recipe), `Steps` and `providers()`. A deploy runs the recipe only when its vars or files changed, and `alchemy drift` reports the steps that would change on the host.
- **Recipes run only from the stack.** `Ssh.Provision` is the one way a recipe reaches a real host: `alchemy deploy --include <Row>` applies one, `alchemy drift` dry-runs them all. `Ssh.Testing.host` runs a recipe against a scripted host for tests. The README describes the layout: the host's module declares its `Ssh.Provision`, and the recipe has a directory of its own.
- **Additions to the pull request:** `sudoPassword` for hosts whose sudo always asks, `password` logins on `connect`, `Steps.compose`, which runs `docker compose up -d` only when Compose would start or recreate a container, `Steps.firewalld`, `memo: false`, and keys from `Alchemy.KeyPair` (its PEMs work as they are, with `Ssh.openSshPublicKey` for an `authorized_keys` line) in place of `generateKeyPair`. `Steps.dnf` with `present` no longer upgrades packages that are already installed.
- Repos that vendored `alchemy/Ssh` can delete their copy and import `shoemaker-alchemy/ssh`. A coding agent in such a repo:
  1. Replaces each `Ssh.Provision`'s `cwd` and `recipe: 'recipe.ts'` with `recipe: <the recipe>`, and gives each `Ssh.make` a `main: import.meta.url` and a `name` unique in its module.
  2. Rewrites `Ssh.Steps.compose.up(...)` to `Ssh.Steps.compose(...)` (its step kind is now `compose`).
  3. Deletes any standalone script that runs a recipe, and its package.json scripts; `alchemy deploy --include <Row>` and `alchemy drift` replace them.
  4. Moves each host's config and vars modules into the module that declares the host, passing outputs (the host's address, keys) rather than constants.
  5. Deploys once: rows written by the old copy lack the `recipe` attribute and re-run their recipe. Run `alchemy drift` only after that deploy.
