import * as Arr from 'effect/Array';
import * as Digest from 'effect/crypto/Digest';
import * as Effect from 'effect/Effect';
import * as Order from 'effect/Order';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';

const Json = Schema.fromJsonString(Schema.Unknown);

const entryOrder = Order.mapInput(
  Order.String,
  ([key]: readonly [string, unknown]) => key,
);

/** A record's entries by key, so that a reordered declaration hashes the same. */
export const sortedEntries = <V>(record: Readonly<Record<string, V>>) =>
  Arr.sort(Rec.toEntries(record), entryOrder);

export const hashJson = Effect.fn(function* (value: ReadonlyArray<unknown>) {
  const json = yield* Schema.encodeEffect(Json)(value);
  const digest = yield* Digest.Digest;

  return yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(json));
});
