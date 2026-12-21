import { Array, Effect, Order, Record, Result, Schema } from 'effect';
import { Json5 } from 'effect/encoding';

import type { Repo } from './repo.ts';

export const LOCK_PATH = 'shoemaker.lock.jsonc';

const Strategy = Schema.Literals(['owned', 'seed', 'managed', 'json-merge']);

export const LockEntry = Schema.Struct({
  // Fingerprint of what shoemaker last wrote (see plan.ts `fingerprint`).
  sha256: Schema.String,
  strategy: Strategy,
  // What the fingerprint covered when it was taken: region ids (managed) or
  // owned key pointers (json-merge). Locks written before this was recorded
  // lack it; their fingerprints cover the current generator's set instead.
  owned: Schema.String.pipe(Schema.Array, Schema.optional),
});

export type LockEntry = typeof LockEntry.Type;

export const Lock = Schema.Struct({
  cliVersion: Schema.String,
  // Each app's kind when shoemaker last wrote it, so a kind change can
  // replace the old kind's untouched starter files. Older locks lack it.
  apps: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  files: Schema.Record(Schema.String, LockEntry),
});

export type Lock = typeof Lock.Type;

export class LockParseError extends Schema.TaggedError<
  LockParseError,
  { readonly brand: unique symbol }
>()('shoemaker/engine/lock/LockParseError', { message: Schema.String }) {}

export const parseLock = Effect.fnUntraced(function* (text: string) {
  // Json5 for its trailing commas; Effect's Jsonc rejects them.
  const parsed = Json5.parse(text);

  if (Result.isFailure(parsed)) {
    return yield* LockParseError.make({
      message: `${LOCK_PATH} is not valid JSONC`,
    });
  }

  return yield* Schema.decodeUnknownEffect(Lock)(parsed.success).pipe(
    Effect.mapError((issue) =>
      LockParseError.make({ message: `${LOCK_PATH}: ${issue.message}` }),
    ),
  );
});

const byPath = Order.mapInput(
  Order.String,
  ([path]: readonly [string, unknown]) => path,
);

const LockText = Schema.fromJsonString(Lock, { space: 2 });

const sorted = <A>(record: Readonly<Record<string, A>>) =>
  Record.fromEntries(Array.sort(Record.toEntries(record), byPath));

// Apps and files sorted by name so the lock diffs cleanly.
export const renderLock = (lock: Lock) =>
  Effect.map(
    Schema.encodeEffect(LockText)(
      lock.apps === undefined
        ? { cliVersion: lock.cliVersion, files: sorted(lock.files) }
        : {
            cliVersion: lock.cliVersion,
            apps: sorted(lock.apps),
            files: sorted(lock.files),
          },
    ),
    (text) => `${text}\n`,
  );

export const readLock = Effect.fnUntraced(function* (repo: Repo) {
  const text = yield* repo.read(LOCK_PATH);

  return text === undefined ? undefined : yield* parseLock(text);
});
