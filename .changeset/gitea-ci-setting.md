---
'shoemaker': patch
---

A repo on Gitea can say so, and gets no GitHub deploy files.

- **`infra.ci.forge`** is `'github'` (the default, so existing configs don't change) or `'gitea'`. For Gitea, sync writes no `infra/github.run.ts`, `infra:github` script or deploy workflow. Shoemaker doesn't generate the Gitea versions: write `infra/gitea.run.ts` with `shoemaker-alchemy/gitea`, and your own deploy workflow.
- **`init`** asks whether to deploy from GitHub Actions, Gitea Actions or neither, with the git remote's host first. It now asks with `--ci none` too. Without prompts, pass `--ci-deploy owner/name --ci-forge gitea`.
- **`adopt`** reads the repository from `infra/gitea.run.ts`.
