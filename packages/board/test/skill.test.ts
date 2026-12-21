import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Option, Stream, String } from 'effect';
import { ChildProcess } from 'effect/process';

const ROOT = `${import.meta.dirname}/..`;

/** Every `bunx board …` the skill tells an agent to run. */
const skillCommands = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const skill = yield* fs.readFileString(`${ROOT}/skills/board/SKILL.md`);

  return Array.map(
    globalThis.Array.from(String.matchAll(/`bunx board ([^`]+)`/gu)(skill)),
    (match) => match[1] ?? '',
  );
});

/** A command's subcommand (the words before its first flag) and its flags. */
const parse = (command: string) => {
  const words = String.split(command, ' ');

  const subcommand = Option.match(
    Array.findFirstIndex(words, String.startsWith('--')),
    { onNone: () => words, onSome: (first) => Array.take(words, first) },
  );

  return {
    subcommand: Array.join(subcommand, ' '),
    flags: Array.filter(words, String.startsWith('--')),
  };
};

const help = Effect.fnUntraced(function* (subcommand: string) {
  const handle = yield* ChildProcess.make(
    'bun',
    [`${ROOT}/cli/src/bin.ts`, ...String.split(subcommand, ' '), '--help'],
    { env: { BOARD_URL: 'http://board.invalid' }, extendEnv: true },
  );

  return yield* handle.stdout.pipe(Stream.decodeText, Stream.mkString);
}, Effect.scoped);

describe('the skill', () => {
  it.effect(
    'runs only subcommands and flags the CLI has',
    () =>
      Effect.gen(function* () {
        const found = yield* skillCommands;
        const commands = Array.map(found, parse);
        expect(commands.length).toBeGreaterThan(5);

        const subcommands = Array.dedupe(
          Array.map(commands, (command) => command.subcommand),
        );

        const helps = yield* Effect.forEach(subcommands, help, {
          concurrency: 4,
        });

        const helpOf = new Map(Array.zip(subcommands, helps));

        for (const { subcommand, flags } of commands) {
          const text = helpOf.get(subcommand) ?? '';
          expect(text, subcommand).toContain(`board ${subcommand} [flags]`);

          for (const flag of flags) {
            expect(text, `${subcommand} ${flag}`).toContain(`${flag} `);
          }
        }
      }).pipe(Effect.provide(NodeServices.layer)),
    60_000,
  );
});
