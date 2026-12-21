import {
  Array,
  Effect,
  Option,
  Predicate,
  Record,
  Schema,
  String,
} from 'effect';

import { decodeJsonc, readWorkspace } from '../checks/workspace.ts';
import { isJsonArray, isJsonRecord } from '../engine/json.ts';
import type { Repo } from '../engine/repo.ts';

const TurboJsonc = Schema.Struct({
  tasks: Schema.optional(
    Schema.Record(
      Schema.String,
      Schema.Struct({ command: Schema.optional(Schema.Json) }),
    ),
  ),
});

// A task `command` is an argv, or a per-toolchain map of them.
const argvOf = (command: Schema.Json | undefined) => {
  const argv = isJsonArray(command)
    ? command
    : isJsonRecord(command)
      ? command.javascript
      : undefined;

  return isJsonArray(argv) && Array.every(argv, Predicate.isString)
    ? argv
    : undefined;
};

// `bun run tsc --noEmit` (a turbo command) runs what the script `tsc --noEmit`
// runs.
const normalize = (words: ReadonlyArray<string>) =>
  Array.join(
    words[0] === 'bun' && words[1] === 'run' ? words.slice(2) : words,
    ' ',
  );

const wordsOf = (script: string) =>
  Array.filter(String.split(String.trim(script), /\s+/u), String.isNonEmpty);

// Package scripts identical to a root turbo.jsonc task `command`. A package
// script overrides the command, so a copy keeps running the old definition
// after the shared one changes.
export const commandCopies = Effect.fnUntraced(function* (repo: Repo) {
  const workspace = yield* readWorkspace(repo);
  const turboSource = yield* repo.read('turbo.jsonc');
  const turbo = decodeJsonc(TurboJsonc, turboSource);

  if (workspace === undefined || Option.isNone(turbo)) return [];

  const commands = new Map(
    Array.flatMap(Record.toEntries(turbo.value.tasks ?? {}), ([name, task]) => {
      const argv = argvOf(task.command);

      return String.includes('#')(name) || argv === undefined
        ? []
        : [[name, normalize(argv)] as const];
    }),
  );

  return Array.flatMap(workspace.packages, (manifest) =>
    Array.flatMap(
      Record.toEntries(manifest.pkg.scripts ?? {}),
      ([name, script]) =>
        commands.get(name) === normalize(wordsOf(script))
          ? [{ manifest, name }]
          : [],
    ),
  );
});
