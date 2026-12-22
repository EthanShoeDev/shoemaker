// Runs after `changeset version`: keeps the text of a changeset that lists
// several packages in one changelog and links to it from the others.
//
//   bun scripts/share-changelog-notes.ts   (part of `bun run changeset:version`)
import { Array, Console, Effect, FileSystem, Path, String } from 'effect';

import { shareLongNotes } from './lib/changelogs.ts';
import { readJsonObject } from './lib/json.ts';
import { repoRoot } from './lib/packages.ts';
import { run, runScript } from './lib/run.ts';

const share = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;

  // The ones this release wrote: published sections stay as they are.
  const changed = yield* run(
    'git',
    ['diff', '--name-only', 'HEAD', '--', 'packages/*/CHANGELOG.md'],
    { cwd: root },
  );

  const changelogs = yield* Effect.forEach(
    Array.filter(String.split(changed, '\n'), String.isNonEmpty),
    Effect.fnUntraced(function* (file) {
      const manifest = yield* readJsonObject(
        path.join(root, path.dirname(file), 'package.json'),
      );

      const text = yield* fs.readFileString(path.join(root, file));

      return { name: globalThis.String(manifest.name), file, text };
    }),
    { concurrency: 'unbounded' },
  );

  // `shoemaker` holds the notes when it can: doctor and the README send
  // people to its changelog for migration steps.
  yield* Effect.forEach(
    shareLongNotes(changelogs, {
      primary: 'shoemaker',
      repo: 'EthanShoeDev/shoemaker',
    }),
    ({ file, text }) => fs.writeFileString(path.join(root, file), text),
    { concurrency: 'unbounded', discard: true },
  );
  yield* Console.log(`Read ${changelogs.length} changelogs.`);
});

share.pipe(runScript);
