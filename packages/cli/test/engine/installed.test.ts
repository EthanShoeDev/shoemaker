import { assert, describe, it } from '@effect/vitest';
import { Effect, FileSystem, Path } from 'effect';

import type { GenerateOptions } from '../../src/engine/generate.ts';
import { Generate, planRepo } from '../../src/engine/sync.ts';
import { scratch, withBun } from '../commands/helpers.ts';
import { presets } from '../presets.ts';

describe('sync reads what the repo installs', () => {
  it.effect(
    'passes every dependency in the root and workspace manifests to the generators',
    () =>
      withBun(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const dir = yield* scratch();
          yield* fs.makeDirectory(path.join(dir, 'apps/site'), {
            recursive: true,
          });
          yield* fs.writeFileString(
            path.join(dir, 'package.json'),
            '{"name":"my-repo","workspaces":{"packages":["apps/*"]},"devDependencies":{"alchemy":"catalog:"}}',
          );
          yield* fs.writeFileString(
            path.join(dir, 'apps/site/package.json'),
            '{"name":"@my/site","dependencies":{"@alchemy.run/sql":"catalog:"},"peerDependencies":{"@alchemy.run/domain":"catalog:"}}',
          );
          let seen: GenerateOptions | undefined;
          const config = presets.minimal;
          assert.isDefined(config);

          if (config === undefined) return;
          yield* planRepo(dir, config).pipe(
            Effect.provideService(Generate, (_, options) => {
              seen = options;

              return { files: [], aggregate: emptyAggregate };
            }),
          );
          assert.sameMembers(
            [...(seen?.installed ?? [])],
            ['alchemy', '@alchemy.run/sql', '@alchemy.run/domain'],
          );
        }),
      ),
  );

  it.effect(
    'passes a root catalog entry that no workspace package depends on yet',
    () =>
      withBun(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const dir = yield* scratch();
          yield* fs.makeDirectory(dir, { recursive: true });
          yield* fs.writeFileString(
            path.join(dir, 'package.json'),
            '{"name":"my-repo","workspaces":{"packages":["apps/*"],"catalog":{"@effect/sql-d1":"4.1.7"}}}',
          );
          let seen: GenerateOptions | undefined;
          const config = presets.minimal;
          assert.isDefined(config);

          if (config === undefined) return;
          yield* planRepo(dir, config).pipe(
            Effect.provideService(Generate, (_, options) => {
              seen = options;

              return { files: [], aggregate: emptyAggregate };
            }),
          );
          assert.include([...(seen?.installed ?? [])], '@effect/sql-d1');
        }),
      ),
  );
});

const emptyAggregate = {
  tasks: [],
  env: [],
  catalog: [],
  nixPackages: [],
  gitignore: [],
  ignore: [],
};
