# shoemaker-alchemy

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
