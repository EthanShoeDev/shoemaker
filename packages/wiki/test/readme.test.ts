import { describe, expect, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Stream, String } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { fixtureRepo, services } from './support.ts';

const BIN = `${import.meta.dirname}/../src/bin.ts`;
const README = `${import.meta.dirname}/../README.md`;

/** Every `wiki ...` line of the README's `sh` blocks. */
const commandsOf = (readme: string) =>
  Array.flatMap(
    globalThis.Array.from(String.matchAll(/```sh\n([\s\S]*?)```/gu)(readme)),
    (block) =>
      Array.filter(
        String.split(block[1] ?? '', '\n'),
        String.startsWith('wiki '),
      ),
  );

describe('the README', () => {
  it.effect(
    'shows commands that each run against the fixture wiki',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const root = yield* fixtureRepo;
        const readme = yield* fs.readFileString(README);
        const commands = commandsOf(readme);

        expect(commands).toContain('wiki check');
        expect(commands).toContain('wiki dev');

        const results = yield* Effect.forEach(
          commands,
          (command) =>
            Effect.scoped(
              Effect.gen(function* () {
                const args = Array.filter(
                  String.split(String.slice(5)(command), ' '),
                  String.isNonEmpty,
                );

                const isDev = args[0] === 'dev';

                const handle = yield* spawner.spawn(
                  ChildProcess.make(
                    'bun',
                    // A free port: the default may be taken on this machine.
                    [BIN, ...args, ...(isDev ? ['--port', '0'] : [])],
                    { cwd: root, extendEnv: true },
                  ),
                );

                // `dev` serves until stopped: it ran once it says where.
                if (isDev) {
                  const output = yield* handle.all.pipe(
                    Stream.decodeText,
                    Stream.takeUntil(String.includes('wiki: serving')),
                    Stream.mkString,
                  );

                  return {
                    command,
                    ok: String.includes('wiki: serving')(output),
                    output,
                  };
                }

                const [output, code] = yield* Effect.all(
                  [
                    handle.all.pipe(Stream.decodeText, Stream.mkString),
                    handle.exitCode,
                  ],
                  { concurrency: 2 },
                );

                return { command, ok: Number(code) === 0, output };
              }),
            ),
          { concurrency: 1 },
        );

        expect(Array.filter(results, (result) => !result.ok)).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );
});
