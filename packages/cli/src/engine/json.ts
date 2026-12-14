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

// Effect's Jsonc rejects trailing commas, which bun.lock always has. Undefined
// when the text does not parse.
export const parseJsonc = (text: string) =>
  Result.getOrUndefined(Json5.parse(text));

// Parses a JSON(C) object, or undefined when the text is not one.
export const parseJsonObject = (text: string) => {
  const value = parseJsonc(text);
  return Predicate.isObject(value) ? value : undefined;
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
  existing: Record<string, unknown>,
  owned: Record<string, unknown>,
): Record<string, unknown> => {
  const ownedKeys = Record.keys(owned);
  const sorted = isSorted(Record.keys(existing)) && isSorted(ownedKeys);
  const keys = Record.keys(existing);
  for (const key of ownedKeys) {
    if (!Record.has(existing, key)) {
      keys.splice(insertionIndex(keys, key, ownedKeys, sorted), 0, key);
    }
  }
  return Record.fromEntries(
    Array.map(keys, (key) => {
      const current = existing[key];
      if (!Record.has(owned, key)) return [key, current] as const;
      const value = owned[key];
      return [
        key,
        Predicate.isObject(current) && Predicate.isObject(value)
          ? mergeJson(current, value)
          : value,
      ] as const;
    }),
  );
};

// RFC 6901 pointers to every owned leaf: what the lock records as the key
// paths shoemaker owned when it wrote the file.
export const ownedPointers = (
  owned: Record<string, unknown>,
  prefix = '',
): ReadonlyArray<string> =>
  Array.flatMap(Record.toEntries(owned), ([key, value]) => {
    const pointer = `${prefix}/${JsonPointer.escapeToken(key)}`;
    return Predicate.isObject(value)
      ? ownedPointers(value, pointer)
      : [pointer];
  });

// List entries in `before` that `after` no longer has, each with the pointer
// of its list. A list `after` lacks entirely loses every entry.
export const droppedEntries = (
  before: unknown,
  after: unknown,
  prefix = '',
): ReadonlyArray<{ readonly pointer: string; readonly entry: unknown }> => {
  if (Array.isArray(before)) {
    const kept: ReadonlyArray<unknown> = Array.isArray(after) ? after : [];
    return Array.filterMap(before, (entry) =>
      Array.containsWith(Equal.equals)(kept, entry)
        ? Result.failVoid
        : Result.succeed({ pointer: prefix === '' ? '/' : prefix, entry }),
    );
  }
  if (!Predicate.isObject(before)) return [];
  const next = Predicate.isObject(after) && !Array.isArray(after) ? after : {};
  return Array.flatMap(Record.toEntries(before), ([key, value]) =>
    droppedEntries(
      value,
      next[key],
      `${prefix}/${JsonPointer.escapeToken(key)}`,
    ),
  );
};

// The owned-key tree back from pointers, in the shape `ownedProjection` reads.
export const shapeOf = (pointers: ReadonlyArray<string>) => {
  const root: Record<string, unknown> = {};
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
      const next = Predicate.isObject(child) ? child : {};
      node[key] = next;
      node = next;
    });
  }
  return root;
};

// The slice of `existing` at the key paths shoemaker owns. Hashing this tells a
// hand edit of an owned value apart from keys the user added alongside.
export const ownedProjection = (
  existing: Record<string, unknown>,
  owned: Record<string, unknown>,
): Record<string, unknown> =>
  Record.fromEntries(
    Array.map(Record.toEntries(owned), ([key, value]) => {
      const current = existing[key];
      return [
        key,
        Predicate.isObject(value) && Predicate.isObject(current)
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

const floorOf = (value: unknown) =>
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
  owned: Record<string, unknown>,
  existing: Record<string, unknown>,
  inMap = false,
  top = true,
): Record<string, unknown> =>
  Record.map(owned, (value, key) => {
    const current = existing[key];
    const nested = inMap || VERSION_MAPS.has(key);
    if (Predicate.isObject(value)) {
      return Predicate.isObject(current)
        ? keepRaisedVersions(value, current, nested, false)
        : value;
    }
    const mine = floorOf(value);
    const theirs = floorOf(current);
    return isFloor(key, inMap, top) &&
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
  value: unknown,
  { own = true }: { readonly own?: boolean } = {},
  inMap = false,
  top = true,
): unknown =>
  Predicate.isObject(value)
    ? Record.map(value, (child, key) =>
        !Predicate.isObject(child) &&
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
export const renderJson = (value: unknown) =>
  Effect.map(
    Schema.encodeUnknownEffect(PrettyJsonText)(value),
    (text) => `${text}\n`,
  );

// Keys sorted at every depth. `undefined` follows JSON: a dropped member, a
// `null` array entry.
const sortKeys = (value: unknown): unknown => {
  if (value === undefined) return null;
  if (Array.isArray(value)) return Array.map(value, sortKeys);
  if (!Predicate.isObject(value)) return value;
  return Record.fromEntries(
    Array.filterMap(Array.sort(Record.keys(value), String.Order), (key) =>
      value[key] === undefined
        ? Result.failVoid
        : Result.succeed([key, sortKeys(value[key])] as const),
    ),
  );
};

// Compact JSON with sorted keys: equal values give equal text, so hashes of it
// are stable.
export const canonicalJson = (value: unknown) =>
  Schema.encodeUnknownEffect(JsonText)(sortKeys(value));
