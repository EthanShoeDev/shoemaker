---
'shoemaker-alchemy': patch
---

Set a Gitea repository's Actions secrets and variables from a stack, as `@alchemy.run/github` does for GitHub:

- **`shoemaker-alchemy/gitea`** exports `Secret`, `Secrets`, `Variable`, `Variables` and `providers()`. It needs `@distilled.cloud/forgejo`, an optional peer dependency, at the version of the other `@distilled.cloud/*` packages.
- **Login:** `alchemy profile edit --add Gitea` stores the instance's URL and an access token. `GITEA_URL` and `GITEA_TOKEN`, when both are set, are used instead.
- A secret or variable already in the repository needs `--adopt` the first time. Adopting or changing one clears its description in Gitea.
