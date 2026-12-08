---
'shoemaker': patch
---

Each repo deploys with one alchemy profile, and its stacks refuse any other,
so a side project never lands on a work account.

- **`init` asks** which alchemy profile the repo deploys with
  (`--alchemy-profile`, default `personal`; blank leaves alchemy's
  `default`) and writes it to `infra.profile`.
- **`infra/profile.ts`** (owned) exports `alchemyProfile` and
  `refuseOtherProfiles()`. New repos' `alchemy.run.ts` and `infra/github.ts`
  call the guard at import, before alchemy opens the state store or logs in
  to Infisical. It throws unless the profile alchemy would pick (`--profile`,
  else `ALCHEMY_PROFILE`, else `default`) is `infra.profile`, and passes in CI,
  where alchemy reads no profile. `alchemyProfile` moved here from
  `infra/infisical.ts`.
- **`.envrc`** exports `ALCHEMY_PROFILE` in its managed region, so a bare
  `bunx alchemy`, `alchemy profile edit` or an Effect script in the dev shell
  uses the repo's profile too.
- **AGENTS.md** tells agents to stop at a profile refusal and never pass
  another `--profile` or change `ALCHEMY_PROFILE` to get past it.
- **Doctor** (`alchemy-profile`) fails while `infra.profile` is unset, or
  while `alchemy.run.ts` or `infra/github.ts` doesn't call
  `refuseOtherProfiles()`.

The guard checks the profile's name, not the account behind it. Credentials
exported in the shell (`CLOUDFLARE_API_TOKEN`, AWS keys) still override any
profile.

Existing repos with `infra.kind: 'alchemy'`, in order:

1. In `shoemaker.config.ts`, set `infra.profile` to the alchemy profile the
   repo deploys with (`personal` for a side project). Ask the user if it
   isn't clear which one; `alchemy profile list` shows what this machine
   has.
2. Bump `shoemaker` to this release, run `bun install`, then
   `bun run shoemaker:sync`. Sync writes `infra/profile.ts`, adds the export
   to `.envrc`, and passes `--profile` in the `infra:*` and `shell` scripts.
   Run `direnv allow` afterwards.
3. `alchemy.run.ts` is a starter file sync never rewrites. At the top, after
   the imports, add:

   ```ts
   import { refuseOtherProfiles } from './infra/profile.ts';

   refuseOtherProfiles();
   ```

   If it re-exports `alchemyProfile` from `./infra/infisical.ts`, import it
   from `./infra/profile.ts` instead.
4. Do the same in `infra/github.ts` if the repo has one, importing from
   `./profile.ts`.
5. Delete any profile guard written by hand, now that the generated one runs:
   a module exporting something like `refuseOtherAccounts` (and its calls in
   every stack), an `ALCHEMY_PROFILE` export in `flake.nix`'s `shellHook`,
   an `ALCHEMY_PROFILE` line in `.env.local` or `.env.schema`, and a hard-coded
   `--profile` in package scripts that sync doesn't own. If such a guard also
   checked something the generated one doesn't (an account ID, the GitHub
   repository in CI), tell the user rather than dropping it silently.
6. Run `bunx shoemaker doctor`; `alchemy-profile` should pass. Prove the
   stacks with typecheck only: never run `infra:*` to test the guard.
