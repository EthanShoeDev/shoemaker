import {
  Array,
  Effect,
  Equal,
  JsonPointer,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  SemVer,
  String,
} from 'effect';
import { Json5 } from 'effect/encoding';

// A JSON object as the Record module reads it.
export type JsonRecord = Record.ReadonlyRecord<string, Schema.Json>;

export const isJsonRecord = (
  value: Schema.Json | undefined,
): value is JsonRecord => Predicate.isObject(value);

export const isJsonArray = (
  value: Schema.Json | undefined,
): value is Schema.JsonArray => Array.isArray(value);

// Effect's Jsonc rejects trailing commas, which bun.lock always has. Undefined
// when the text does not parse, or holds a JSON5 number (Infinity, NaN) JSON
// has no form for.
export const parseJsonc = (text: string) =>
  Result.getSuccess(Json5.parse(text)).pipe(
    Option.flatMap(Schema.decodeUnknownOption(Schema.Json)),
    Option.getOrUndefined,
  );

// Parses a JSON(C) object, or undefined when the text is not one.
export const parseJsonObject = (text: string) => {
  const value = parseJsonc(text);

  return isJsonRecord(value) ? value : undefined;
};

const isSorted = (keys: ReadonlyArray<string>) =>
  Array.every(
    keys,
    (key, index) => index === 0 || (keys[index - 1] ?? '') <= key,
  );

// Where a key shoemaker adds goes, so an upgraded file reads like a fresh one:
// in sorted position when both sides are sorted (the catalog), else right
// after the owned key that precedes it in the generated object.
const insertionIndex = (
  keys: ReadonlyArray<string>,
  key: string,
  ownedKeys: ReadonlyArray<string>,
  sorted: boolean,
) => {
  if (sorted) {
    return Option.getOrElse(
      Array.findFirstIndex(keys, (existing) => existing > key),
      () => keys.length,
    );
  }

  const before = Array.reverse(ownedKeys.slice(0, ownedKeys.indexOf(key)));
  const anchor = Array.findFirst(before, (owned) => keys.includes(owned));

  if (Option.isSome(anchor)) return keys.indexOf(anchor.value) + 1;
  const after = ownedKeys.slice(ownedKeys.indexOf(key) + 1);

  return Option.match(
    Array.findFirst(after, (owned) => keys.includes(owned)),
    {
      onNone: () => keys.length,
      onSome: (successor) => keys.indexOf(successor),
    },
  );
};

// Existing keys keep their order and unowned keys survive. Objects merge key
// by key; anything else (arrays included) is replaced.
export const mergeJson = (
  existing: JsonRecord,
  owned: JsonRecord,
): JsonRecord => {
  const ownedKeys = Record.keys(owned);
  const sorted = isSorted(Record.keys(existing)) && isSorted(ownedKeys);
  const keys = Record.keys(existing);

  for (const key of ownedKeys) {
    if (!Record.has(existing, key)) {
      keys.splice(insertionIndex(keys, key, ownedKeys, sorted), 0, key);
    }
  }

  return Record.fromEntries(
    Array.filterMap(keys, (key) => {
      const current = existing[key];
      const value = Record.has(owned, key) ? owned[key] : current;

      if (value === undefined) return Result.failVoid;

      return Result.succeed([
        key,
        Record.has(owned, key) && isJsonRecord(current) && isJsonRecord(value)
          ? mergeJson(current, value)
          : value,
      ] as const);
    }),
  );
};

// RFC 6901 pointers to every owned leaf: what the lock records as the key
// paths shoemaker owned when it wrote the file.
export const ownedPointers = (
  owned: JsonRecord,
  prefix = '',
): ReadonlyArray<string> =>
  Array.flatMap(Record.toEntries(owned), ([key, value]) => {
    const pointer = `${prefix}/${JsonPointer.escapeToken(key)}`;

    return isJsonRecord(value) ? ownedPointers(value, pointer) : [pointer];
  });

// List entries in `before` that `after` no longer has, each with the pointer
// of its list. A list `after` lacks entirely loses every entry.
export const droppedEntries = (
  before: Schema.Json,
  after: Schema.Json | undefined,
  prefix = '',
): ReadonlyArray<{ readonly pointer: string; readonly entry: Schema.Json }> => {
  if (isJsonArray(before)) {
    const kept: ReadonlyArray<Schema.Json> = isJsonArray(after) ? after : [];

    return Array.filterMap(before, (entry) =>
      Array.containsWith(Equal.equals)(kept, entry)
        ? Result.failVoid
        : Result.succeed({ pointer: prefix === '' ? '/' : prefix, entry }),
    );
  }

  if (!isJsonRecord(before)) return [];
  const next: JsonRecord = isJsonRecord(after) ? after : {};

  return Array.flatMap(Record.toEntries(before), ([key, value]) =>
    droppedEntries(
      value,
      next[key],
      `${prefix}/${JsonPointer.escapeToken(key)}`,
    ),
  );
};

// What `ownedTree` builds: objects down to a `true` at each owned leaf.
interface OwnedNode {
  [key: string]: OwnedNode | true;
}

// The owned-key tree back from pointers, in the shape `ownedProjection` reads.
export const ownedTree = (pointers: ReadonlyArray<string>) => {
  const root: OwnedNode = {};

  for (const pointer of pointers) {
    const keys = Array.map(
      String.split(pointer, '/').slice(1),
      JsonPointer.unescapeToken,
    );

    let node = root;
    Array.forEach(keys, (key, index) => {
      if (index === keys.length - 1) {
        if (!Predicate.isObject(node[key])) node[key] = true;

        return;
      }

      const child = node[key];
      const next = child === undefined || child === true ? {} : child;
      node[key] = next;
      node = next;
    });
  }

  return root;
};

// The slice of `existing` at the key paths shoemaker owns. Hashing this tells a
// hand edit of an owned value apart from keys the user added alongside.
export const ownedProjection = (
  existing: JsonRecord,
  owned: JsonRecord,
): JsonRecord =>
  Record.fromEntries(
    Array.map(Record.toEntries(owned), ([key, value]) => {
      const current = existing[key];

      return [
        key,
        isJsonRecord(value) && isJsonRecord(current)
          ? ownedProjection(current, value)
          : (current ?? null),
      ] as const;
    }),
  );

// Dependency versions are a floor, not a pin: a repo may run ahead of what
// shoemaker writes. These keys hold `name: spec` maps (`catalogs` holds maps
// of them), and only plain `1.2.3`, `^1.2.3` and `~1.2.3` specs count.
const VERSION_MAPS = new Set([
  'catalog',
  'catalogs',
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'overrides',
  'peerDependencies',
  'resolutions',
]);

const VERSION_SPEC = /^[~^]?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/u;

const floorOf = (value: Schema.Json | undefined) =>
  Predicate.isString(value)
    ? Option.fromNullishOr(VERSION_SPEC.exec(value)?.[1]).pipe(
        Option.flatMap((version) => Result.getSuccess(SemVer.parse(version))),
      )
    : Option.none<SemVer.SemVer>();

// A package's own top-level `version` is a floor too: shoemaker writes 0.0.0
// and changesets owns it from the first release on.
const isFloor = (key: string, inMap: boolean, top: boolean) =>
  inMap || (top && key === 'version');

// `owned` with each spec the existing file already raises kept as the file
// has it, so a sync never moves a dependency (or the package) back.
export const keepRaisedVersions = (
  owned: JsonRecord,
  existing: JsonRecord,
  inMap = false,
  top = true,
): JsonRecord =>
  Record.map(owned, (value, key) => {
    const current = existing[key];
    const nested = inMap || VERSION_MAPS.has(key);

    if (isJsonRecord(value)) {
      return isJsonRecord(current)
        ? keepRaisedVersions(value, current, nested, false)
        : value;
    }

    const mine = floorOf(value);
    const theirs = floorOf(current);

    return current !== undefined &&
      isFloor(key, inMap, top) &&
      theirs.pipe(
        Option.zipWith(mine, SemVer.isGreaterThan),
        Option.exists((raised) => raised),
      )
      ? current
      : value;
  });

// `value` with every version spec in a dependency map blanked, so a hash of
// it ignores version bumps but still sees a spec turned into `catalog:`.
// `own: false` leaves the package's own version alone, the way locks written
// before it was a floor hashed it.
export const maskVersions = (
  value: Schema.Json,
  { own = true }: { readonly own?: boolean } = {},
  inMap = false,
  top = true,
): Schema.Json =>
  isJsonRecord(value)
    ? Record.map(value, (child, key) =>
        !isJsonRecord(child) &&
        isFloor(key, inMap, top && own) &&
        Option.isSome(floorOf(child))
          ? '<version>'
          : maskVersions(child, { own }, inMap || VERSION_MAPS.has(key), false),
      )
    : value;

// Compact JSON text, e.g. a quoted string or one value on one line.
export const JsonText = Schema.fromJsonString(Schema.Json);
const PrettyJsonText = Schema.fromJsonString(Schema.Json, { space: 2 });

// A JSON file as shoemaker writes it: two-space indent, trailing newline.
export const renderJson = (value: Schema.Json) =>
  Effect.map(Schema.encodeEffect(PrettyJsonText)(value), (text) => `${text}\n`);

// Keys sorted at every depth.
const sortKeys = (value: Schema.Json): Schema.Json => {
  if (isJsonArray(value)) return Array.map(value, sortKeys);

  if (!isJsonRecord(value)) return value;
  const record: JsonRecord = value;

  return Record.fromEntries(
    Array.map(
      Array.sort(Record.keys(record), String.Order),
      (key) => [key, sortKeys(record[key] ?? null)] as const,
    ),
  );
};

// Compact JSON with sorted keys: equal values give equal text, so hashes of it
// are stable.
export const canonicalJson = (value: Schema.Json) =>
  Schema.encodeEffect(JsonText)(sortKeys(value));
