import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Option from 'effect/Option';
import { ChildProcess } from 'effect/process';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

const ROOT = `${import.meta.dirname}/..`;

/** Every `bunx board …` the skill tells an agent to run. */
const skillCommands = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const skill = yield* fs.readFileString(`${ROOT}/skills/board/SKILL.md`);
  return Arr.map(
    Array.from(Str.matchAll(/`bunx board ([^`]+)`/gu)(skill)),
    (match) => match[1] ?? '',
  );
});

/** A command's subcommand (the words before its first flag) and its flags. */
const parse = (command: string) => {
  const words = Str.split(command, ' ');
  const subcommand = Option.match(
    Arr.findFirstIndex(words, Str.startsWith('--')),
    { onNone: () => words, onSome: (first) => Arr.take(words, first) },
  );
  return {
    subcommand: Arr.join(subcommand, ' '),
    flags: Arr.filter(words, Str.startsWith('--')),
  };
};

const help = Effect.fnUntraced(function* (subcommand: string) {
  const handle = yield* ChildProcess.make(
    'bun',
    [`${ROOT}/cli/src/bin.ts`, ...Str.split(subcommand, ' '), '--help'],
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
        const commands = Arr.map(found, parse);
        expect(commands.length).toBeGreaterThan(5);
        const subcommands = Arr.dedupe(
          Arr.map(commands, (command) => command.subcommand),
        );
        const helps = yield* Effect.forEach(subcommands, help, {
          concurrency: 4,
        });
        const helpOf = new Map(Arr.zip(subcommands, helps));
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
