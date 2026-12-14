---
'shoemaker-alchemy': patch
---

Provision hosts over SSH from a stack, ahead of Alchemy's `alchemy/Ssh` ([alchemy-run/alchemy#1862](https://github.com/alchemy-run/alchemy/pull/1862)):

- **`shoemaker-alchemy/ssh`** exports `Provision`, `connect`, `make` (a recipe), `Steps` and `providers()`. A deploy runs the recipe only when its vars or files changed, and `alchemy drift` reports the steps that would change on the host.
- **Additions to the pull request:** `sudoPassword` for hosts whose sudo always asks, `password` logins on `connect`, and `Steps.compose`, which runs `docker compose up -d` only when Compose would start or recreate a container.
- Repos that vendored `alchemy/Ssh` can delete their copy and import `shoemaker-alchemy/ssh`. `Ssh.Steps.compose.up(...)` from an earlier copy is now `Ssh.Steps.compose(...)`, and its step kind is `compose`.
