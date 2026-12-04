# shoemaker-alchemy

## 0.2.15

No changes in this release.

## 0.2.14

### Patch Changes

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Add the `alchemy-shell` CLI (`shoemaker-alchemy/shell`) for running any local
  command with the secrets declared by an Alchemy stack's `secrets` list for a
  chosen stage, without planning, deploying or opening state.

- [`c6ac2e9`](https://github.com/EthanShoeDev/shoemaker/commit/c6ac2e9ae2e3b13ad74a54f52d74632aa524a312) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `stacks/github.ts` creates Infisical's `/ci` folder itself. Alchemy's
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

## 0.2.13

### Patch Changes

- [`982e3d2`](https://github.com/EthanShoeDev/shoemaker/commit/982e3d23126fe8286f13011534d54bdf009f1fe5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New package: `shoemaker-alchemy`, Alchemy resources upstream doesn't ship
  yet, each written as upstream would and deleted once it does. First:
  `Infisical.Project` from `shoemaker-alchemy/infisical`
  ([alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206)).
  It is released with the CLI and the config packages, at their version.
  
  Generated repos with a CI deploy now create their Infisical project:
  `stacks/github.ts` makes it at `infra.infisicalProject`'s slug, with delete
  protection on, before the CI identity. `infra.infisicalProject` takes a slug
  (the wizard offers the repo's name) or, as before, a UUID; with a UUID the
  stack uses that project as is. The profile's Infisical identity needs
  permission to create projects, and becomes the new project's admin.
  
  Existing repos keep working unchanged: their config names a UUID. To let
  `stacks/github.ts` own an existing project instead:
  
  1. In Infisical, open the project's settings and copy its slug.
  2. Set `infra.infisicalProject` in `shoemaker.config.ts` to that slug, then
     run `bun run shoemaker:sync` and `bun install`. Sync adds
     `shoemaker-alchemy` and `@distilled.cloud/infisical` to `package.json`.
  3. In `stacks/github.ts` (sync never rewrites it):
     - add `import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';`;
     - add `ShoemakerInfisical.providers()` to the `Layer.mergeAll(...)` in
       `providers`;
     - replace `const project = yield* infisicalProject;` with
       `const slug = yield* infisicalProject;`, and after the line reading
       `INFISICAL_DOMAIN` add:
  
       ```ts
       const { id: project } = yield* ShoemakerInfisical.Project('Project', {
         slug,
         deleteProtection: true,
       });
       ```
  4. Deploy it once with `bun run infra:github --adopt`: the project already
     exists, and Infisical projects carry no owner tag, so alchemy asks before
     taking it over. Later deploys need no flag.
