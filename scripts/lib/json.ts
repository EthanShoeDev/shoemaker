import { Array, Effect, FileSystem, Predicate, Record, Schema } from 'effect';

import { renderJson } from '../../packages/cli/src/engine/json.ts';

const JsonObject = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Json),
);

// package.json and friends as plain objects: unknown keys are kept, so a
// read-modify-write round trip never drops fields.
export const readJsonObject = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const raw = yield* fs.readFileString(file);

  return { ...(yield* Schema.decodeEffect(JsonObject)(raw)) };
});

export const stringRecord = (
  value: Schema.Json | undefined,
): Record<string, string> =>
  Predicate.isObject(value)
    ? Record.fromEntries(
        Array.filter(
          Record.toEntries(value),
          (entry): entry is [string, string] => Predicate.isString(entry[1]),
        ),
      )
    : {};

export const writeJson = Effect.fnUntraced(function* (
  file: string,
  value: Schema.Json,
) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* renderJson(value);
  yield* fs.writeFileString(file, text);
});
