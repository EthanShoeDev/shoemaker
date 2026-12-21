// Moves every pin in packages/cli/src/versions.ts to npm's `latest`, keeping
// each spec's operator (exact, `^`, `~`) and each family together:
// - a shared constant (`effect`, `alchemy`, ...) follows the first package
//   that uses it;
// - the Effect family moves only when every member exists at the new version;
// - Expo packages take the ranges the new Expo SDK pins
//   (bundledNativeModules.json), as `expo install --fix` would;
// - the Alchemy constant moves with its packages and the @distilled.cloud one
//   to the SDK version that Alchemy release pins, and the root catalog's pins
//   of those families follow them.
// Nothing moves backwards, and non-npm specs are left alone.
//
//   bun scripts/update-versions.ts [--dry-run] [--changeset]
import {
  Array,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  RegExp,
  Result,
  Schema,
  SemVer,
  String,
} from 'effect';
import { Command, Flag } from 'effect/cli';
import { HttpClient } from 'effect/http';

import { isJsonRecord } from '../packages/cli/src/engine/json.ts';
import {
  CATALOG_FOLLOWS,
  effectFamily,
  isAlchemyPackage,
  NPM_SPEC,
  versions,
} from '../packages/cli/src/versions.ts';
import { vendorAgentSkills } from './lib/agent-skills.ts';
import { readJsonObject, stringRecord } from './lib/json.ts';
import { vendorOpenspecSkills } from './lib/openspec-skills.ts';
import { onNpm, repoRoot } from './lib/packages.ts';
import { run, runScript } from './lib/run.ts';

const VERSIONS_FILE = 'packages/cli/src/versions.ts';

// Shared with web apps, which take npm's latest rather than Expo's pin.
const NOT_FROM_EXPO = new Set(['react', 'react-dom']);

// Pins that stay put until their reason no longer holds.
const HELD: Readonly<Record<string, string>> = {
  '@babel/core': "Expo's Metro presets need Babel 7 (see versions.ts)",
  oxlint:
    '`effect-tsgo patch --oxlint` refuses an oxlint @effect/tsgo does not list (see versions.ts)',
  'oxlint-tsgolint': '@effect/tsgo does not list a newer one (see versions.ts)',
  typescript:
    '`effect-tsgo patch` refuses a TypeScript @effect/tsgo does not list (see versions.ts)',
};

// An @alchemy.run package that pins the @distilled.cloud SDKs, and the SDK.
const DISTILLED_USER = '@alchemy.run/infisical';
const DISTILLED_SDK = '@distilled.cloud/infisical';

class RegistryError extends Schema.TaggedError<
  RegistryError,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/scripts/update-versions/RegistryError', {
  url: Schema.String,
  status: Schema.Finite,
}) {
  override get message() {
    return `${this.url} answered ${this.status}`;
  }
}

const DistTags = Schema.Struct({ latest: Schema.String });

const PinningManifest = Schema.Struct({
  dependencies: Schema.Struct({ [DISTILLED_SDK]: Schema.String }),
});

const NativeModules = Schema.Record(Schema.String, Schema.String);

const fetchJson = Effect.fnUntraced(function* <S extends Schema.Top>(
  url: string,
  schema: S,
) {
  const response = yield* HttpClient.get(url);

  if (response.status !== 200) {
    return yield* RegistryError.make({ url, status: response.status });
  }

  const body = yield* response.json;

  return yield* Schema.decodeEffect(schema)(body);
});

// `name` -> the constant its entry names (`effect,` or `'x': tanstackRouter`).
const constantsOf = (source: string) => {
  const literals = new Map(
    Array.map(
      [...String.matchAll(/^const (\w+) = '([^']+)';$/gmu)(source)],
      (match) => [match[1] ?? '', match[2] ?? ''] as const,
    ),
  );

  // Every entry that takes a constant's value, and each constant's first.
  const users = new Set<string>();
  const anchors = new Map<string, string>();

  for (const match of String.matchAll(
    /^ {2}(?:'([^']+)'|([\w-]+))(?:: (\w+))?,$/gmu,
  )(source)) {
    const name = match[1] ?? match[2] ?? '';
    const constant = match[3] ?? match[2] ?? '';

    if (!literals.has(constant)) continue;
    users.add(name);

    if (!anchors.has(constant)) anchors.set(constant, name);
  }

  return { literals, users, anchors };
};

interface Change {
  readonly name: string;
  readonly from: string;
  readonly to: string;
}

const targetSpec = (current: string, latest: string) => {
  const spec = NPM_SPEC.exec(current);

  if (spec === null) return undefined;
  const [, operator = '', version = ''] = spec;

  const newer = Result.map(
    Result.all([SemVer.parse(latest), SemVer.parse(version)]),
    ([candidate, pinned]) => SemVer.isGreaterThan(candidate, pinned),
  );

  return Result.getOrElse(newer, () => false)
    ? `${operator}${latest}`
    : undefined;
};

const proposeChanges = Effect.fnUntraced(function* (source: string) {
  const { literals, users, anchors } = constantsOf(source);
  const pinned: Readonly<Record<string, string>> = versions;

  // One lookup per literal entry and per constant (through its first user).
  // Pins that are not npm versions (snapshot URLs) are never looked up: npm
  // may not know the name at all.
  const lookups = [
    ...Array.filter(
      Record.keys(pinned),
      (name) => !users.has(name) && NPM_SPEC.test(pinned[name] ?? ''),
    ),
    ...anchors.values(),
  ];

  const lookedUp = yield* Effect.forEach(
    lookups,
    (name) =>
      Effect.map(
        fetchJson(
          `https://registry.npmjs.org/-/package/${name}/dist-tags`,
          DistTags,
        ),
        (tags) => [name, tags.latest] as const,
      ),
    { concurrency: 8 },
  );

  const latest = new Map(lookedUp);

  const changes: Array<Change> = [];
  const held: Array<string> = [];

  const propose = (name: string, from: string, to: string | undefined) => {
    if (to !== undefined && to !== from) changes.push({ name, from, to });
  };

  yield* Effect.forEach(
    literals,
    Effect.fnUntraced(function* ([constant, value]) {
      const anchor = anchors.get(constant);
      const reason = anchor === undefined ? undefined : HELD[anchor];

      if (reason !== undefined) {
        held.push(`${constant} ${value}: ${reason}`);

        return;
      }

      const newest = anchor === undefined ? undefined : latest.get(anchor);

      if (newest === undefined) return;

      const version =
        constant === 'distilled'
          ? (yield* fetchJson(
              `https://registry.npmjs.org/${DISTILLED_USER}/${latest.get('alchemy') ?? 'latest'}`,
              PinningManifest,
            )).dependencies[DISTILLED_SDK]
          : newest;

      const to = targetSpec(value, version);

      if (to !== undefined && constant === 'effect') {
        const missing = yield* Effect.filter(effectFamily, (name) =>
          Effect.map(onNpm(`${name}/${version}`), (found) => !found),
        );

        if (missing.length > 0) {
          held.push(
            `effect ${version}: not yet published for ${Array.join(missing, ', ')}`,
          );

          return;
        }
      }

      propose(`const ${constant}`, value, to);
    }),
    { concurrency: 1, discard: true },
  );

  const expoTo = Option.match(
    Array.findFirst(changes, (change) => change.name === 'const expoSdk'),
    { onNone: () => pinned.expo, onSome: (change) => change.to },
  );

  const expoVersion = NPM_SPEC.exec(expoTo ?? '')?.[2];

  const expoPins =
    expoVersion === undefined
      ? {}
      : yield* fetchJson(
          `https://unpkg.com/expo@${expoVersion}/bundledNativeModules.json`,
          NativeModules,
        );

  for (const [name, current] of Record.toEntries(pinned)) {
    if (users.has(name)) continue;
    const reason = HELD[name];

    if (reason !== undefined) {
      held.push(`${name} ${current}: ${reason}`);
      continue;
    }

    const fromExpo = NOT_FROM_EXPO.has(name) ? undefined : expoPins[name];

    if (fromExpo !== undefined) {
      propose(name, current, fromExpo);
      continue;
    }

    const version = latest.get(name);

    if (version !== undefined)
      propose(name, current, targetSpec(current, version));
  }

  return { changes, held };
});

const applyChanges = (source: string, changes: ReadonlyArray<Change>) =>
  Array.reduce(changes, source, (text, { name, from, to }) => {
    const pattern = String.startsWith('const ')(name)
      ? new globalThis.RegExp(
          `^(${RegExp.escape(name)} = )'${RegExp.escape(from)}';$`,
          'mu',
        )
      : new globalThis.RegExp(
          `^( {2}(?:'${RegExp.escape(name)}'|${RegExp.escape(name)}): )'${RegExp.escape(from)}',$`,
          'mu',
        );

    const end = String.startsWith('const ')(name) ? ';' : ',';

    return String.replace(pattern, `$1'${to}'${end}`)(text);
  });

// The root package.json text with each Alchemy catalog pin moved to its
// family's new version, and each pin in CATALOG_FOLLOWS to its new one;
// everything else stays byte for byte.
const followingCatalog = (
  text: string,
  catalog: Readonly<Record<string, string>>,
  moved: {
    readonly alchemy: string | undefined;
    readonly distilled: string | undefined;
  },
  changes: ReadonlyArray<Change>,
) =>
  Array.reduce(Record.toEntries(catalog), text, (acc, [name, from]) => {
    const followed = Array.contains(CATALOG_FOLLOWS, name)
      ? Array.findFirst(changes, (change) => change.name === name).pipe(
          Option.map((change) => change.to),
          Option.getOrUndefined,
        )
      : undefined;

    if (!isAlchemyPackage(name) && followed === undefined) return acc;

    const to =
      followed ??
      (String.startsWith('@distilled.cloud/')(name)
        ? moved.distilled
        : moved.alchemy);

    return to === undefined || to === from
      ? acc
      : String.replace(`"${name}": "${from}"`, `"${name}": "${to}"`)(acc);
  });

const versionsNote = (changes: ReadonlyArray<Change>) =>
  changes.length === 0
    ? ''
    : `Generated repos get newer dependency versions:

${Array.join(
  Array.map(
    changes,
    ({ name, from, to }) =>
      `- \`${String.replace('const ', '')(name)}\`: ${from} → ${to}`,
  ),
  '\n',
)}

`;

const skillsNote = (skillsMoved: boolean) =>
  skillsMoved
    ? `Generated repos get the current text of Kit Langton's agent skills.

`
    : '';

const changesetOf = (changes: ReadonlyArray<Change>, skillsMoved: boolean) =>
  `---
'shoemaker': patch
---

${versionsNote(changes)}${skillsNote(skillsMoved)}Existing repos: \`bun run shoemaker:sync\`, then \`bun install\`. A version the
repo already raised past these stays as it is.
`;

const updateVersions = Command.make(
  'update-versions',
  {
    dryRun: Flag.Boolean('dry-run').pipe(
      Flag.withDescription('Print the changes; write nothing'),
      Flag.withDefault(false),
    ),
    changeset: Flag.Boolean('changeset').pipe(
      Flag.withDescription('Also write a patch changeset listing the changes'),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* ({ dryRun, changeset }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* repoRoot;
    const file = path.join(root, VERSIONS_FILE);
    const source = yield* fs.readFileString(file);
    const { changes, held } = yield* proposeChanges(source);

    yield* Effect.forEach(held, (note) => Console.log(`held: ${note}`), {
      concurrency: 1,
      discard: true,
    });

    // Kit's site may be down; the version pins still move, and the run says so.
    const skillsMoved = dryRun
      ? false
      : yield* vendorAgentSkills.pipe(
          Effect.catch((error) =>
            Console.log(`skills not refreshed: ${error.message}`).pipe(
              Effect.as(false),
            ),
          ),
        );

    if (skillsMoved) yield* Console.log("Kit Langton's skills changed.");

    if (changes.length === 0) {
      if (skillsMoved && changeset) {
        yield* fs.writeFileString(
          path.join(root, '.changeset/update-versions.md'),
          changesetOf(changes, skillsMoved),
        );
      }

      return yield* Console.log('Every pin is on latest.');
    }

    yield* Effect.forEach(
      changes,
      ({ name, from, to }) => Console.log(`${name}: ${from} -> ${to}`),
      { concurrency: 1, discard: true },
    );

    if (dryRun) return;
    yield* fs.writeFileString(file, applyChanges(source, changes));

    const movedTo = (constant: string) =>
      Array.findFirst(changes, ({ name }) => name === `const ${constant}`).pipe(
        Option.map(({ to }) => to),
        Option.getOrUndefined,
      );

    const moved = {
      alchemy: movedTo('alchemy'),
      distilled: movedTo('distilled'),
    };

    const catalogMoves =
      moved.alchemy !== undefined ||
      moved.distilled !== undefined ||
      Array.some(changes, (change) =>
        Array.contains(CATALOG_FOLLOWS, change.name),
      );

    if (catalogMoves) {
      // This repo's own pins follow, so shoemaker-alchemy and shoemaker-wiki
      // build against what generated repos get.
      const manifestFile = path.join(root, 'package.json');
      const manifest = yield* fs.readFileString(manifestFile);
      const { workspaces } = yield* readJsonObject(manifestFile);

      const catalog = stringRecord(
        isJsonRecord(workspaces) ? workspaces.catalog : undefined,
      );

      yield* fs.writeFileString(
        manifestFile,
        followingCatalog(manifest, catalog, moved, changes),
      );
      // The root catalog moved, so the lockfile follows.
      yield* run('bun', ['install', '--lockfile-only'], { cwd: root });
    }

    const openspec = Array.findFirst(
      changes,
      (change) => change.name === '@fission-ai/openspec',
    );

    // The skills sync writes are the pinned CLI's.
    if (Option.isSome(openspec)) yield* vendorOpenspecSkills(openspec.value.to);

    if (changeset) {
      yield* fs.writeFileString(
        path.join(root, '.changeset/update-versions.md'),
        changesetOf(changes, skillsMoved),
      );
    }
  }),
).pipe(Command.withDescription("Move versions.ts pins to npm's latest"));

updateVersions.pipe(Command.run({ version: '0.0.0' }), runScript);
