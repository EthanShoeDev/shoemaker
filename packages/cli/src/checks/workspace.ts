import {
  Array,
  Effect,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  RegExp,
  Result,
  Schema,
  SemVer,
  SemVerRange,
  String,
} from 'effect';
import { Json5 } from 'effect/encoding';

import { mergeJson, parseJsonObject } from '../engine/json.ts';
import type { Repo } from '../engine/repo.ts';

// Shared readers for doctor checks, repo checks and adopt: they all
// walk the same package.json files and edit them without reformatting.

export const decodeJsonc = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  text: string | undefined,
) =>
  text === undefined
    ? Option.none<S['Type']>()
    : Json5.parse(text).pipe(
        Result.getOrUndefined,
        Schema.decodeUnknownOption(schema),
      );

const StringRecord = Schema.Record(Schema.String, Schema.String);

const Workspaces = Schema.Union([
  Schema.Array(Schema.String),
  Schema.Struct({
    packages: Schema.String.pipe(Schema.Array, Schema.optional),
    catalog: Schema.optional(StringRecord),
  }),
]);

export const PackageJson = Schema.Struct({
  name: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  type: Schema.optional(Schema.String),
  packageManager: Schema.optional(Schema.String),
  devEngines: Schema.optional(Schema.Unknown),
  bin: Schema.optional(Schema.Union([Schema.String, StringRecord])),
  exports: Schema.optional(Schema.Unknown),
  main: Schema.optional(Schema.String),
  scripts: Schema.optional(StringRecord),
  dependencies: Schema.optional(StringRecord),
  devDependencies: Schema.optional(StringRecord),
  peerDependencies: Schema.optional(StringRecord),
  optionalDependencies: Schema.optional(StringRecord),
  workspaces: Schema.optional(Workspaces),
  catalog: Schema.optional(StringRecord),
  catalogSkip: Schema.String.pipe(Schema.Array, Schema.optional),
  patchedDependencies: Schema.optional(StringRecord),
});

export type PackageJson = typeof PackageJson.Type;

export const DEP_TYPES = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
] as const;

export type DepType = (typeof DEP_TYPES)[number];

export interface Manifest {
  // Repo-relative path of the package.json.
  readonly path: string;
  // Repo-relative package directory ('' for the root).
  readonly dir: string;
  readonly text: string;
  readonly pkg: PackageJson;
}

export const dirOf = (file: string) =>
  Option.match(String.lastIndexOf('/')(file), {
    onNone: () => '',
    onSome: (slash) => String.slice(0, slash)(file),
  });

export const readManifest = Effect.fnUntraced(function* (
  repo: Repo,
  path: string,
) {
  const text = yield* repo.read(path);
  const pkg = decodeJsonc(PackageJson, text);

  if (text === undefined || Option.isNone(pkg)) return undefined;
  const manifest: Manifest = { path, dir: dirOf(path), text, pkg: pkg.value };

  return manifest;
});

type Workspaces = NonNullable<PackageJson['workspaces']>;

const isList = (workspaces: Workspaces): workspaces is ReadonlyArray<string> =>
  Array.isArray(workspaces);

export const workspacePatterns = (pkg: PackageJson) => {
  const { workspaces } = pkg;

  if (workspaces === undefined) return [];

  return isList(workspaces) ? workspaces : (workspaces.packages ?? []);
};

const nestedCatalog = (pkg: PackageJson) =>
  pkg.workspaces === undefined || isList(pkg.workspaces)
    ? undefined
    : pkg.workspaces.catalog;

export const catalogOf = (pkg: PackageJson) =>
  nestedCatalog(pkg) ?? pkg.catalog ?? {};

// Where `--fix` writes catalog entries: bun reads `workspaces.catalog` or a
// top-level `catalog` (the only option when `workspaces` is an array).
export const catalogPath = (pkg: PackageJson): ReadonlyArray<string> =>
  pkg.workspaces !== undefined &&
  !isList(pkg.workspaces) &&
  (nestedCatalog(pkg) !== undefined || pkg.catalog === undefined)
    ? ['workspaces', 'catalog']
    : ['catalog'];

export interface Workspace {
  readonly root: Manifest;
  // Workspace packages, excluding the root.
  readonly packages: ReadonlyArray<Manifest>;
  readonly catalog: Readonly<Record<string, string>>;
}

export const readWorkspace = Effect.fnUntraced(function* (repo: Repo) {
  const root = yield* readManifest(repo, 'package.json');

  if (root === undefined) return undefined;
  const patterns = workspacePatterns(root.pkg);
  const excluded = new Set<string>();
  const included = new Set<string>();

  yield* Effect.forEach(
    patterns,
    Effect.fnUntraced(function* (pattern) {
      const negated = String.startsWith('!')(pattern);

      const base = String.replace(
        /\/$/u,
        '',
      )(negated ? String.slice(1)(pattern) : pattern);

      const matches = yield* repo.glob(`${base}/package.json`);

      for (const match of matches) (negated ? excluded : included).add(match);
    }),
    { concurrency: 1, discard: true },
  );

  const paths = Array.sort(
    Array.filter(included, (path) => !excluded.has(path)),
    Order.String,
  );

  const manifests = yield* Effect.forEach(
    paths,
    (path) => readManifest(repo, path),
    { concurrency: 1 },
  );

  const packages = Array.filter(manifests, Predicate.isNotUndefined);

  const workspace: Workspace = { root, packages, catalog: catalogOf(root.pkg) };

  return workspace;
});

export const allManifests = (workspace: Workspace) => [
  workspace.root,
  ...workspace.packages,
];

export const allDeps = (pkg: PackageJson) => ({
  ...pkg.peerDependencies,
  ...pkg.optionalDependencies,
  ...pkg.devDependencies,
  ...pkg.dependencies,
});

export const hasDep = (pkg: PackageJson, name: string) =>
  Record.has(allDeps(pkg), name);

// `@scope/name` -> `scope`.
export const scopeOf = (name: string | undefined) =>
  name !== undefined && String.startsWith('@')(name)
    ? String.indexOf('/')(name).pipe(
        Option.map((slash) => String.slice(1, slash)(name)),
        Option.getOrUndefined,
      )
    : undefined;

export const kebab = (value: string) => {
  // Not String.kebabCase: that splits digits off too (`web2` -> `web-2`), and
  // keeps letters package names cannot have.
  const slug = String.noCase(value, {
    delimiter: '-',
    splitRegExp: /([a-z0-9])([A-Z])/gu,
    stripRegExp: /[^A-Za-z0-9]+/gu,
  });

  return /^[a-z]/u.test(slug) ? slug : `x-${slug}`;
};

// The version a spec names (`^7`, `~1.2`, `>=1.2.3-rc.1`), missing parts as 0.
// SemVer.parse takes exact versions only and SemVerRange has no lower bound.
const SPEC = /(\d+)(?:\.(\d+))?(?:\.(\d+)(-[0-9A-Za-z.-]+)?)?/u;

const versionOf = (spec: string) =>
  Option.fromNullOr(SPEC.exec(spec)).pipe(
    Option.flatMap(([, major = '0', minor = '0', patch = '0', pre = '']) =>
      Result.getSuccess(SemVer.parse(`${major}.${minor}.${patch}${pre}`)),
    ),
  );

export const isNewerVersion = (a: string, b: string) =>
  versionOf(a).pipe(
    Option.zipWith(versionOf(b), SemVer.isGreaterThan),
    Option.getOrElse(() => false),
  );

// Whether a range admits a version. A spec that is not a range (`latest`, a
// URL) makes no claim, so it admits anything.
export const admits = (range: string, version: string) =>
  Result.match(Result.all([SemVerRange.parse(range), SemVer.parse(version)]), {
    onFailure: () => true,
    onSuccess: ([parsedRange, parsed]) =>
      SemVerRange.matches(parsedRange, parsed),
  });

export const majorOf = (version: string) =>
  versionOf(version).pipe(
    Option.map((parsed) => parsed.major),
    Option.getOrUndefined,
  );

const indentOf = (text: string) => /\n([ \t]+)"/u.exec(text)?.[1] ?? '  ';

// Sets the value at `path` in a package.json, keeping its key order, indent,
// line endings and final newline. A new key goes in sorted position when the
// map around it is sorted (catalogs).
export const editJson = (
  text: string,
  path: ReadonlyArray<string>,
  value: string,
) => {
  const existing = parseJsonObject(text);

  if (existing === undefined) return text;
  const [first = '', ...rest] = path;

  const owned = {
    [first]: Array.reduceRight(
      rest,
      value,
      (inner: Schema.Json, key): Schema.Json => ({ [key]: inner }),
    ),
  };

  const JsonText = Schema.fromJsonString(Schema.Json, {
    space: indentOf(text),
  });

  return Option.match(
    Schema.encodeUnknownOption(JsonText)(mergeJson(existing, owned)),
    {
      onNone: () => text,
      onSome: (json) => {
        const edited = String.endsWith('\n')(text) ? `${json}\n` : json;

        return String.includes('\r\n')(text)
          ? String.replaceAll('\n', '\r\n')(edited)
          : edited;
      },
    },
  );
};

// Accumulates edits to many files so several fixes can touch one file.
// `undefined` content means deleted. Files first seen through `set` have an
// unknown original, so they are always reported.
const UNREAD = Symbol('unread');

export const makeEditor = (
  initial: Iterable<{ readonly path: string; readonly text: string }>,
) => {
  const original = new Map<string, string | typeof UNREAD>();
  const current = new Map<string, string | undefined>();

  for (const file of initial) {
    original.set(file.path, file.text);
    current.set(file.path, file.text);
  }

  return {
    get: (path: string) => current.get(path),
    set: (path: string, text: string | undefined) => {
      if (!original.has(path)) original.set(path, UNREAD);
      current.set(path, text);
    },
    update: (path: string, f: (text: string) => string) => {
      const text = current.get(path);

      if (text !== undefined) current.set(path, f(text));
    },
    changes: () =>
      pipe(
        [...current],
        Array.filter(([path, text]) => original.get(path) !== text),
        Array.map(([path, content]) => ({ path, content })),
      ),
  };
};

const COMMAND_START = globalThis.String.raw`(^|[\s;&|(]|&&|\|\|)`;

// Matches `tool` as a command word inside a script (not `effect-tsgo`, not
// `oxlint-tsgolint`).
export const commandWord = (tool: string) =>
  new globalThis.RegExp(
    globalThis.String.raw`${COMMAND_START}${RegExp.escape(tool)}(?=\s|$)`,
    'u',
  );

export const invokes = (script: string, tool: string) =>
  commandWord(tool).test(script);

// Strips line and block comments from TS source well enough for the regex
// checks doctor runs on config files (keeps `https://` inside strings).
export const stripComments = (source: string) =>
  pipe(
    source,
    String.replaceAll(/\/\*[\s\S]*?\*\//gu, ''),
    String.replaceAll(/(^|[^:'"`\\])\/\/.*$/gmu, '$1'),
  );

// Each distinct string with how often it occurs, most frequent first.
export const countsOf = (values: ReadonlyArray<string>) =>
  Array.sort(
    Array.map(
      Record.toEntries(Array.groupBy(values, (value) => value)),
      ([value, group]) => [value, group.length] as const,
    ),
    Order.flip(
      Order.mapInput(
        Order.Number,
        (entry: readonly [string, number]) => entry[1],
      ),
    ),
  );

// The workspace scope (most common `@x/` among packages), never `repo`.
export const scopeFor = (workspace: Workspace) => {
  const scopes = Array.flatMap(workspace.packages, (manifest) => {
    const scope = scopeOf(manifest.pkg.name);

    return scope === undefined || scope === 'repo' ? [] : [scope];
  });

  const [best] = countsOf(scopes);
  const rootName = workspace.root.pkg.name ?? 'project';

  return kebab(
    best?.[0] ??
      scopeOf(rootName) ??
      String.replace(/^@[^/]+\//u, '')(rootName),
  );
};
