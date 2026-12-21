// Publishes every publishable package whose version is not on npm yet, then
// tags the release. Used by .github/workflows/release.yml as the changesets
// `publish-script` (`changeset publish` runs npm on the package directory,
// which cannot resolve bun's catalog: and workspace: specs; publish-package.ts
// packs with bun first). `changeset git-tag` inherits CHANGESETS_OUTPUT from
// the action and records each new tag there; the action pushes those tags and
// makes a GitHub release for each.
//
// Turbo runs each package's `release:publish` (scripts/publish-package.ts)
// after its build and its dependencies' publishes, so no order is kept here.
//
// CI authenticates with npm trusted publishing, which cannot create a
// package, so CI skips a name npm has never seen. Publish a new package once
// by hand, then trust this repo's release.yml for it, and let CI publish
// within 2 days or the trust expires. npm refuses to run inside the repo (the
// root devEngines names bun), so login and trust run from outside it:
//
//   (cd ~ && <repo>/node_modules/.bin/npm login) && bun run release
//   (cd ~ && <repo>/node_modules/.bin/npm trust github <name> \
//     --repo EthanShoeDev/shoemaker --file release.yml --allow-publish)
//
//   bun scripts/release.ts [--dry-run]
import { Array, Console, Effect } from 'effect';
import { Command, Flag } from 'effect/cli';

import {
  publishStatus,
  publishablePackages,
  repoRoot,
} from './lib/packages.ts';
import { runInherit, runScript } from './lib/run.ts';

const release = Command.make(
  'release',
  {
    dryRun: Flag.Boolean('dry-run').pipe(
      Flag.withDescription('Pack and list each tarball; publish nothing'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ dryRun }) {
    const packages = yield* publishablePackages;

    const pending = yield* Effect.filter(packages, (pkg) =>
      Effect.map(publishStatus(pkg), (status) => status === 'pending'),
    );

    if (pending.length === 0) return yield* Console.log('Nothing to publish.');

    const root = yield* repoRoot;
    yield* runInherit('bunx', ['turbo', 'run', 'release:publish'], {
      cwd: root,
      env: dryRun ? { SHOEMAKER_RELEASE_DRY_RUN: 'true' } : {},
    });

    if (!dryRun)
      yield* runInherit('bunx', ['changeset', 'git-tag'], { cwd: root });

    const names = Array.join(
      Array.map(pending, (pkg) => `${pkg.name}@${pkg.version}`),
      ', ',
    );

    yield* Console.log(`${dryRun ? 'Would publish' : 'Published'}: ${names}`);
  }),
).pipe(Command.withDescription('Publish packages that are not on npm yet'));

release.pipe(Command.run({ version: '0.0.0' }), runScript);
