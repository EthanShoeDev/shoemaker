import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Config, Effect, FileSystem, Path, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { formatContent } from '../../../src/engine/format.ts';
import { profileSource } from '../../../src/generators/infra/profile.ts';

// The generated guard, run as a stack runs it: written where `effect`
// resolves (a gitignored .cache), imported by a stand-in stack in its own
// process, with exactly the environment and arguments of each case.
const writeStack = Effect.fnUntraced(function* (
  name: string,
  profile: string | undefined,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const dir = path.resolve(
    import.meta.dirname,
    '../../../.cache/profile-guard',
    name,
  );

  yield* fs.makeDirectory(dir, { recursive: true });
  const module = path.join(dir, 'profile.ts');
  const source = yield* formatContent(module, profileSource('probe', profile));
  yield* fs.writeFileString(module, source);
  const stack = path.join(dir, 'stack.ts');
  yield* fs.writeFileString(
    stack,
    "import { Effect } from 'effect';\n\nimport { refuseOtherProfiles } from './profile.ts';\n\nEffect.runSync(refuseOtherProfiles);\n",
  );

  return stack;
});

const runStack = Effect.fnUntraced(function* (
  stack: string,
  env: Readonly<Record<string, string>>,
  args: ReadonlyArray<string> = [],
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const PATH = yield* Config.String('PATH');

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make('bun', [stack, 'deploy', ...args], {
          env: { PATH, ...env },
          extendEnv: false,
        }),
      );

      const [stderr, code] = yield* Effect.all(
        [
          handle.stderr.pipe(Stream.decodeText, Stream.mkString),
          handle.exitCode,
        ],
        { concurrency: 2 },
      );

      return { refused: Number(code) !== 0, stderr };
    }),
  );
});

describe('generated alchemy profile guard', () => {
  it.effect(
    'refuses any profile but the repo’s, from the flag or the shell',
    () =>
      Effect.gen(function* () {
        const stack = yield* writeStack('personal', 'personal');

        // [label, environment, arguments, refused]
        const cases: ReadonlyArray<
          readonly [
            string,
            Readonly<Record<string, string>>,
            ReadonlyArray<string>,
            boolean,
          ]
        > = [
          ['default', {}, [], true],
          ['env', { ALCHEMY_PROFILE: 'work' }, [], true],
          [
            'flag over env',
            { ALCHEMY_PROFILE: 'personal' },
            ['--profile', 'work'],
            true,
          ],
          ['flag=', {}, ['--profile=work'], true],
          ['flag', {}, ['--profile', 'personal'], false],
          ['flag= personal', {}, ['--profile=personal'], false],
          ['env personal', { ALCHEMY_PROFILE: 'personal' }, [], false],
          // Alchemy reads no profile in CI.
          ['ci', { CI: 'true', ALCHEMY_PROFILE: 'work' }, [], false],
        ];

        for (const [label, env, args, refused] of cases) {
          const run = yield* runStack(stack, env, args);
          assert.strictEqual(run.refused, refused, label);
        }

        const { stderr } = yield* runStack(stack, { ALCHEMY_PROFILE: 'work' });
        assert.include(stderr, "alchemy would use profile 'work'");
        assert.include(stderr, 'exports ALCHEMY_PROFILE=personal');
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );

  it.effect('passes every profile when infra.profile is unset', () =>
    Effect.gen(function* () {
      const stack = yield* writeStack('unset', undefined);
      const run = yield* runStack(stack, { ALCHEMY_PROFILE: 'work' });
      assert.isFalse(run.refused, run.stderr);
    }).pipe(Effect.provide(BunServices.layer)),
  );
});
