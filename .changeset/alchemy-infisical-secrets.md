---
'shoemaker': patch
---

Alchemy stacks read Infisical themselves, through `@alchemy.run/infisical`,
and GitHub no longer holds an Infisical credential.

- Every Alchemy package now comes from the pkg.alchemy.run preview build of one
  alchemy `main` commit (`970583f`), not npm: the stacks need
  `Infisical.ProjectIdentity`, `Infisical.Secret` and `GitHub.Secrets`, which
  no release has yet. Root `overrides` hold each one to that build, and the
  weekly version update moves them. A preview is deleted about a week after
  `main` moves on, so sync a repo that sat idle before deploying it.
- With alchemy and a secrets manager, the new `infra.infisicalProject` (the
  Infisical project's UUID; `init` asks, or `--infisical-project`) is written
  to the owned `stacks/infisical.ts`. `alchemy.run.ts` takes
  `secrets: stageSecrets` from it: stage `prod` reads Infisical's `prod`
  environment, every other stage `dev`. `stacks/infisical-guard.ts` refuses
  any Infisical login that would not reach `INFISICAL_DOMAIN`.
- The `infra:*` scripts call alchemy directly, no longer inside `varlock run` or
  `secretspec run`, and the secretspec-only `alchemy` script is gone.
- On a workstation alchemy logs in through your alchemy profile:
  `alchemy profile edit --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN`.
- With `infra.ci`, `stacks/github.ts` creates the Infisical identity CI logs
  in as with GitHub's OIDC token (`viewer`, bound to this repository), and
  writes `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` as Actions secrets.
  On Cloudflare, it writes the deploy token and account ID into Infisical
  (`prod`, folder `/ci`) instead of GitHub. `deploy.yml` passes only those two
  secrets, requests `id-token: write`, and checks only Infisical's and GitHub's
  credentials before deploying.
- `doctor` (`alchemy-secrets`) reports a repo that hasn't moved.

`sync` rewrites `stacks/infisical.ts`, `stacks/infisical-guard.ts`, the
scripts, the root overrides and `deploy.yml`, but never `alchemy.run.ts` or
`stacks/github.ts`. Synced alone, deploys would run without their secrets,
and CI would expect secrets nothing has written yet. In a repo with alchemy
and a secrets manager, a coding agent does the rest, in this order. Steps
marked **user** need the user's Infisical and GitHub access: ask, and wait.

1. **User**: create (or pick) the repo's Infisical project, and add the
   Infisical login to the alchemy profile with the command above. Run
   `alchemy profile show` and check that the Infisical entry's `apiBaseUrl`
   is the self-hosted instance. Do not print or write the URL anywhere. With
   `infra.ci`, the user's own Infisical identity also needs project rights to
   manage machine identities and write secrets.
2. **User** (with `infra.ci` on Cloudflare): create the folder `/ci` in the
   project's `prod` environment.
3. Add `infisicalProject: '<project uuid>'` under `infra` in
   `shoemaker.config.ts`, then run `bunx shoemaker@latest sync` and
   `bun install`.
4. Before committing, edit the two seeds:
   1. In `alchemy.run.ts`, import `stageSecrets` from `./stacks/infisical.ts`
      and add `secrets: stageSecrets,` to the Stack's options, after `state`.
   2. With `infra.ci`, copy `stacks/github.ts` aside, then run
      `bunx shoemaker@latest sync --force stacks/github.ts` to regenerate it.
      Carry over from the copy anything the repo added by hand, and keep the
      stack name and the cloud resources' logical IDs (`DeployToken`,
      `GitHubOidc`, `GitHubActionsRole`) so their state carries over.
5. Run the repo's lint, typecheck and `bunx shoemaker doctor`; `alchemy-secrets`
   must pass.
6. **User**: run `bun run infra:plan` to see that the Stack loads its secrets.
   With `infra.ci`, run `bun run infra:github` **before pushing**. It creates
   the CI identity, its two Actions secrets and the `/ci` values. It also
   deletes the Actions secrets the old stack wrote and the new one doesn't
   (`INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_DOMAIN`, and on
   Cloudflare with a secrets manager `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`). Until the next step lands, the old `deploy.yml`
   can't deploy.
7. Commit and push, and watch the first deploy. Then check the repository's
   Actions secrets: any of those names that's still there was added by hand
   and can be deleted.

To go back, revert the commit and run `bun run infra:github` again from the
reverted tree.
