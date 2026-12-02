# shoemaker-alchemy

Alchemy resources that projects built with shoemaker need and Alchemy doesn't
ship yet. Each one is written as upstream would write it, in the layout, style
and idioms of the `@alchemy.run/*` package it belongs in, and each is deleted
once upstream ships it.

| Import | Stands in for | Resources | Upstream issue |
|---|---|---|---|
| `shoemaker-alchemy/infisical` | `@alchemy.run/infisical` | `Project` | [#2206](https://github.com/alchemy-run/alchemy/issues/2206) |

**On Alchemy preview builds.** Like the repo, this package runs on the
`pkg.alchemy.run` build of one Alchemy `main` commit. A host overrides
`alchemy`, every `@alchemy.run/*` package, and the `@distilled.cloud/*` SDKs
they use to that commit's builds, all from the same commit; this repo's root
`package.json` pins the ones the package is tested with.

```sh
bun add shoemaker-alchemy effect alchemy @alchemy.run/infisical @distilled.cloud/infisical
```

## Infisical

```ts
// stacks/infisical-project.ts
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Infisical from 'shoemaker-alchemy/infisical';

export default Alchemy.Stack(
  'my-app-infisical',
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Infisical.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const project = yield* Infisical.Project('Project', {
      slug: 'my-app',
      deleteProtection: true,
    });
    return { project: project.id };
  }),
);
```

`Infisical.providers()` logs in as `@alchemy.run/infisical` does, from the
alchemy profile or `INFISICAL_TOKEN`. A stack that also uses upstream's
Infisical resources merges both `providers()`.

A stack can't create the project its own `secrets` read from, so the project
gets a stack of its own, deployed first. The other stacks name the project by
its slug: `Infisical.Secrets({ project: 'my-app', environment: 'prod' })`.
That needs a machine identity's login, which the alchemy profile's
universal-auth is. The identity that creates the project becomes its admin.

## How the code is kept

- One folder per upstream package, named for its directory under Alchemy's
  `packages/` (`infisical/` is `packages/infisical/`), with `src/` as upstream
  lays it out. A file can go into an upstream pull request as it is.
- Upstream's style, outside this repo's oxlint, oxfmt and jscpd. The tests in
  `test/` follow the repo's rules, and run against a fake of the service's API,
  never the real one.
- Nothing of any one project: no slugs, hosts or accounts. What a project
  wants is a prop its stack sets.
- Each folder's `UPSTREAM.md` links the upstream issue, names the Alchemy
  commit it is written against, lists where it differs from what upstream
  would ship, and says how to switch once upstream ships it.
- A new resource starts from an upstream issue: find it, or open one, and link
  it.
