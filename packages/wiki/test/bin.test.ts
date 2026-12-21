import { describe, expect, it } from '@effect/vitest';
import { Effect, FileSystem, Option, Stream, String } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { withVerified } from '../src/cli.ts';
import { fixtureRepo, git, services } from './support.ts';

const BIN = `${import.meta.dirname}/../src/bin.ts`;

/** Runs the `wiki` bin under Bun, as a host's scripts do. */
const wikiWith = Effect.fnUntraced(function* (
  env: Record<string, string>,
  cwd: string,
  ...args: ReadonlyArray<string>
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make('bun', [BIN, ...args], {
          cwd,
          env,
          extendEnv: true,
        }),
      );

      const [output, code] = yield* Effect.all(
        [handle.all.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
        { concurrency: 2 },
      );

      return { code: Number(code), output };
    }),
  );
});

const wiki = (cwd: string, ...args: ReadonlyArray<string>) =>
  wikiWith({}, cwd, ...args);

const inRepo = <A, E>(
  test: (
    root: string,
  ) => Effect.Effect<
    A,
    E,
    FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
  >,
) =>
  fixtureRepo.pipe(
    Effect.flatMap(test),
    Effect.scoped,
    Effect.provide(services('.')),
  );

describe('the wiki bin', () => {
  it.effect(
    'build links thread references to BOARD_APP_URL, and not when it is empty',
    () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const page = `${root}/dist/wiki/training/scaling.html`;

          const linked = yield* wikiWith(
            { BOARD_APP_URL: 'https://board.example.com/' },
            root,
            'build',
          );

          expect(linked).toEqual({
            code: 0,
            output: 'wiki: built dist/wiki\n',
          });

          const linkedPage = yield* fs.readFileString(page);

          expect(linkedPage).toContain(
            'href="https://board.example.com/?thread=scale-runs"',
          );

          const unlinked = yield* wikiWith(
            { BOARD_APP_URL: '' },
            root,
            'build',
          );

          expect(unlinked.code).toBe(0);
          const unlinkedPage = yield* fs.readFileString(page);

          expect(unlinkedPage).toContain('(<code>scale-runs</code>)');
        }),
      ),
    60_000,
  );

  it.effect(
    'check exits 0 on a clean wiki and 1 with each problem listed',
    () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const clean = yield* wiki(root, 'check');

          expect(clean).toEqual({ code: 0, output: 'wiki: no problems\n' });

          yield* fs.writeFileString(
            `${root}/wiki/setup.md`,
            `${yield* fs.readFileString(`${root}/wiki/setup.md`)}\n[gone](/gone/)\n`,
          );

          const broken = yield* wiki(root, 'check');

          expect(broken.code).toBe(1);
          expect(broken.output).toContain(
            'wiki/setup.md:33: Link "/gone/" points to /gone/, which is no page.',
          );
        }),
      ),
    60_000,
  );

  it.effect(
    'verify sets verified to HEAD and changes nothing else',
    () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const file = `${root}/wiki/training/scaling.md`;
          const before = yield* fs.readFileString(file);
          const head = yield* git(root, 'rev-parse', 'HEAD');

          const result = yield* wiki(root, 'verify', '/training/scaling/');

          expect(result.code).toBe(0);
          const after = yield* fs.readFileString(file);

          expect(after).toBe(
            String.replace(
              'order: 1\n',
              `order: 1\nverified: ${head}\n`,
            )(before),
          );

          // Run again: the field's line is rewritten in place.
          yield* wiki(root, 'verify', 'wiki/training/scaling.md');
          const again = yield* fs.readFileString(file);

          expect(again).toBe(after);
        }),
      ),
    60_000,
  );

  it.effect(
    'status lists markers by state and exits 0 whatever their age',
    () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const result = yield* wiki(root, 'status');

          expect(result.code).toBe(0);
          expect(result.output).toMatch(
            /^idea\n {2}2026-11-30 \(\d+ days\) {2}\/plans\/caching\/ · Shards {2}wiki\/plans\/caching\.md:12\n/u,
          );
          expect(result.output).toContain('building\n  2026-12-01');
        }),
      ),
    60_000,
  );

  it.effect(
    'catalog writes llms.txt',
    () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          yield* fs.remove(`${root}/wiki/llms.txt`);

          const written = yield* wiki(root, 'catalog');

          expect(written).toEqual({
            code: 0,
            output: 'wiki: wrote wiki/llms.txt (5 pages)\n',
          });

          expect((yield* wiki(root, 'check')).code).toBe(0);
        }),
      ),
    60_000,
  );
});

describe('withVerified', () => {
  it('keeps CRLF line endings and refuses a page without frontmatter', () => {
    expect(
      withVerified(
        '---\r\ntitle: A\r\nverified: abc1234\r\n---\r\n\r\nBody\r\n',
        'def5678',
      ),
    ).toEqual(
      Option.some(
        '---\r\ntitle: A\r\nverified: def5678\r\n---\r\n\r\nBody\r\n',
      ),
    );

    expect(withVerified('# No frontmatter\n', 'def5678')).toEqual(
      Option.none(),
    );
  });
});
