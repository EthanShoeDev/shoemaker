import { assert, describe, it } from '@effect/vitest';
import { Array as Arr, Effect } from 'effect';

import { ignoredSources } from '../../src/doctor/ignored-sources.ts';
import { makeRepo } from '../../src/engine/repo-live.ts';
import { git, run, scratch, withBun, writeText } from '../commands/helpers.ts';

const failed = (dir: string) =>
  Effect.gen(function* () {
    const repo = yield* makeRepo(dir);
    const findings = yield* ignoredSources.run(repo);
    return Arr.map(
      Arr.filter(findings, (f) => !f.ok),
      (f) => f.path,
    );
  });

describe('ignored-sources', () => {
  it.effect(
    'reports ignored TypeScript folders outside .external/ and nothing else',
    () =>
      withBun(
        Effect.gen(function* () {
          const dir = yield* scratch();
          yield* writeText(
            dir,
            '.gitignore',
            'docs/cloned-repos-as-docs/\nnotes/\n.external/\ndist/\nnode_modules/\n',
          );
          yield* writeText(
            dir,
            'docs/cloned-repos-as-docs/effect/src/index.ts',
            'export {};\n',
          );
          // Ignored, but no TypeScript in it.
          yield* writeText(dir, 'notes/todo.md', '# todo\n');
          yield* writeText(
            dir,
            '.external/effect/src/index.ts',
            'export {};\n',
          );
          yield* writeText(dir, 'dist/index.d.ts', 'export {};\n');
          yield* writeText(dir, 'node_modules/x/index.d.ts', 'export {};\n');
          yield* writeText(dir, 'src/index.ts', 'export {};\n');

          // Outside git, nothing is ignored.
          const outside = yield* makeRepo(dir).pipe(
            Effect.flatMap(ignoredSources.run),
          );
          assert.deepStrictEqual(outside, []);

          yield* git(dir, 'init', '-q');
          const inside = yield* failed(dir);
          assert.deepStrictEqual(inside, ['docs/cloned-repos-as-docs']);
        }),
      ),
  );

  it.effect('passes once the clone moves into .external/', () =>
    withBun(
      Effect.gen(function* () {
        const dir = yield* scratch();
        yield* writeText(dir, '.gitignore', '.external/\n');
        yield* writeText(dir, '.external/clone/a.ts', 'export {};\n');
        yield* git(dir, 'init', '-q');
        const findings = yield* makeRepo(dir).pipe(
          Effect.flatMap(ignoredSources.run),
        );
        assert.deepStrictEqual(
          Arr.map(findings, (f) => f.ok),
          [true],
        );
      }),
    ),
  );

  it.effect('adopt prints the finding', () =>
    withBun(
      Effect.gen(function* () {
        const dir = yield* scratch();
        yield* writeText(dir, '.gitignore', 'vendor-docs/\n');
        yield* writeText(dir, 'vendor-docs/lib/a.ts', 'export {};\n');
        yield* writeText(
          dir,
          'package.json',
          '{ "name": "my-repo", "private": true }\n',
        );
        yield* git(dir, 'init', '-q');
        const output: Array<string> = [];
        yield* run(['adopt', dir], output);
        const text = Arr.join(output, '\n');
        assert.include(text, 'vendor-docs is gitignored');
        assert.include(text, 'move it into .external/');
      }),
    ),
  );
});
