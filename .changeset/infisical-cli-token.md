---
'shoemaker': patch
---

The setup comment in `infra/infisical.ts` also says how to log alchemy in to
Infisical as yourself on a workstation, with the token of your `infisical
login`. Machine identities and CI's OIDC login work as before, and a profile
that has one needs no change.

To use your own account in an existing repo, once per machine and alchemy
profile:

1. **Join the project.** In Infisical, add your account to the repo's project
   (`infra.infisicalProject`). A project a stack created has only the identity
   that created it as a member, and reading it as anyone else fails with a 403.
2. **Log in.** With `INFISICAL_DOMAIN` set, the user runs
   `infisical login --domain "$INFISICAL_DOMAIN"`. Don't skip it: with an
   expired login, the next command can hang.
3. **Store the token.** Add `--profile <name>` when the repo sets
   `infra.profile`, and use `--add` instead of `--reconfigure` if the profile
   has no Infisical login yet:

   ```sh
   infisical user get token --plain --silent |
     bunx alchemy profile edit --reconfigure Infisical --method access-token \
       --set token=- --set apiBaseUrl=env:INFISICAL_DOMAIN
   ```

4. **Check.** `bun run secrets:check` must read every stage.

The token expires with the CLI's login, after about 10 days; repeat steps 2 and
3 then. If that becomes annoying, shoemaker may vendor Alchemy's Infisical login
and have it ask the CLI for the token.
