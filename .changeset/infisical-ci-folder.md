---
'shoemaker': patch
'shoemaker-alchemy': patch
---

`stacks/github.ts` creates Infisical's `/ci` folder itself. Alchemy's
`Infisical.Secret` writes only into a folder that exists, and Alchemy has no
folder resource, so since 0.2.13 the Cloudflare credentials stack failed at
its two `/ci` secrets until you made the folder by hand.

- `shoemaker-alchemy/infisical` has `Infisical.Folder`
  ([alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206)).
  Its `secretPath` is the `path` to give a secret in it, so the secret is
  written after the folder. Renaming it keeps what is in it; deleting it
  deletes everything in it.
- With `infra.ci`, Cloudflare and a secrets manager, the generated
  `stacks/github.ts` declares the `prod` folder `/ci` and writes
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to its `secretPath`. A
  repo whose `infra.infisicalProject` is a project UUID now installs
  `shoemaker-alchemy` for the folder too.

Sync never rewrites `stacks/github.ts`. In a repo that has one with the two
`/ci` secrets:

1. Run `bunx shoemaker@latest sync`, then `bun install`. `package.json` now
   lists `shoemaker-alchemy` and `@distilled.cloud/infisical`.
2. In `stacks/github.ts`, if it doesn't have them yet, add
   `import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';` and
   `ShoemakerInfisical.providers()` to the stack's `providers`, next to
   `Infisical.providers()`.
3. Before the two `Infisical.Secret`s, declare the folder:

   ```ts
   const ciFolder = yield* ShoemakerInfisical.Folder('CiFolder', {
     project,
     environment: 'prod',
     name: 'ci',
   });
   ```

   Then change both secrets' `path: '/ci'` to `path: ciFolder.secretPath`.
4. Plan it from a workstation:
   `bunx alchemy plan --config stacks/github.ts --stage prod` (add
   `--profile <name>` if `infra.profile` is set). Expect one new
   `Infisical.Folder`. The two secrets may show as replaced, because their
   path isn't known until the folder exists; the replacement keeps the same
   Infisical rows.
5. Run `bun run infra:github`. If you made `/ci` by hand, the deploy fails
   with `OwnedBySomeoneElse` on the folder: run
   `bun run infra:github --adopt` once, and the stack takes it over.
