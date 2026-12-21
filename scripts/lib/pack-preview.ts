// Preview builds for the registry at PREVIEW_REGISTRY (Alchemy's
// @alchemy.run/pkg). `pkg pack` packs with pnpm, so this repo packs with Bun,
// as its npm releases do, and then does what `pkg pack` does after packing:
// rewrite dependencies on other packages of this repo to their content URLs,
// repack reproducibly, and describe the result in a manifest `pkg publish`
// reads.
import { gunzipSync, gzipSync } from 'node:zlib';

import {
  MANIFEST_FILE,
  ManifestJson,
  type ManifestPackage,
} from '@alchemy.run/pkg/Manifest';
import { manifestArtifactName, tarballUrl } from '@alchemy.run/pkg/Protocol';
import {
  Array,
  DateTime,
  Effect,
  FileSystem,
  Option,
  Order,
  Path,
  Record,
  Schema,
  String,
} from 'effect';
import { Digest } from 'effect/crypto';
import { packTar, type ParsedTarEntryWithData, unpackTar } from 'modern-tar';

import {
  isJsonRecord,
  renderJson,
} from '../../packages/cli/src/engine/json.ts';
import type { JsonRecord } from '../../packages/cli/src/engine/json.ts';
import { packLocal } from './pack-local.ts';
import { publishablePackages, repoRoot } from './packages.ts';
import { run } from './run.ts';

export const PREVIEW_REGISTRY = 'https://shoemaker-pkg.ethanshoe.dev';

// The install comment's one group: every package here is a shoemaker one.
const GROUP = { name: 'shoemaker', collapsed: false };

// The sections a consumer installs. devDependencies are never installed from
// a tarball, so they keep the versions `bun pm pack` resolved.
const INSTALLED = [
  'dependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

const MANIFEST_ENTRY = 'package/package.json';

class PreviewPackError extends Schema.TaggedError<
  PreviewPackError,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/scripts/lib/pack-preview/PreviewPackError', {
  message: Schema.String,
}) {}

const PackageJson = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Json),
);

// A raw tarball from `bun pm pack`, and the package directory it came from.
interface RawTarball {
  readonly dir: string;
  readonly file: string;
}

// `@scope/name` -> `scope+name.tgz`, as `pkg pack` names its files.
const tarballFile = (name: string) =>
  `${String.replace('/', '+')(String.replace(/^@/u, '')(name))}.tgz`;

// Callers provide Digest (Digest.layerWebCrypto).
const sha256 = (bytes: Uint8Array) =>
  Effect.flatMap(Digest.Digest, (digest) =>
    digest.digestHex(Digest.sha256, bytes),
  );

const unpack = (bytes: Uint8Array) =>
  Effect.promise(() => unpackTar(gunzipSync(bytes)));

const manifestOf = Effect.fnUntraced(function* (
  file: string,
  entries: ReadonlyArray<ParsedTarEntryWithData>,
) {
  const data = Option.flatMap(
    Array.findFirst(entries, (entry) => entry.header.name === MANIFEST_ENTRY),
    (entry) => Option.fromNullishOr(entry.data),
  );

  if (Option.isNone(data)) {
    return yield* PreviewPackError.make({
      message: `${file} has no ${MANIFEST_ENTRY}`,
    });
  }

  return yield* Schema.decodeEffect(PackageJson)(
    new TextDecoder().decode(data.value),
  );
});

// Points every installed dependency found in `links` at its URL. Key order is
// kept: it is part of the tarball's bytes.
const rewriteDependencies = (
  manifest: JsonRecord,
  links: ReadonlyMap<string, string>,
) => {
  const rewritten = { ...manifest };

  for (const section of INSTALLED) {
    const deps = manifest[section];

    if (!isJsonRecord(deps)) continue;
    rewritten[section] = Record.map(
      deps,
      (spec, name) => links.get(name) ?? spec,
    );
  }

  return rewritten;
};

// Files keep only whether they are executable; times and owners are fixed,
// entries sorted, and gzip's level set, so the same files give the same
// bytes.
const EPOCH = DateTime.toDateUtc(DateTime.makeUnsafe(0));

// oxlint-disable-next-line no-bitwise -- a tar mode is a bit field: any execute bit set
const executable = (mode: number) => (mode & 0o111) !== 0;

const normalized = (entry: ParsedTarEntryWithData, data: Uint8Array) => ({
  header: {
    name: entry.header.name,
    size: data.byteLength,
    mode: executable(entry.header.mode ?? 0) ? 0o755 : 0o644,
    type: entry.header.type ?? 'file',
    mtime: EPOCH,
    uid: 0,
    gid: 0,
    uname: '',
    gname: '',
  },
  data,
});

const byEntryName = Order.mapInput(
  String.Order,
  (entry: ParsedTarEntryWithData) => entry.header.name,
);

const repack = Effect.fnUntraced(function* (
  file: string,
  raw: Uint8Array,
  links: ReadonlyMap<string, string>,
) {
  const entries = yield* unpack(raw);
  const manifest = yield* manifestOf(file, entries);
  const rewritten = yield* renderJson(rewriteDependencies(manifest, links));

  const files = Array.map(Array.sort(entries, byEntryName), (entry) =>
    normalized(
      entry,
      entry.header.name === MANIFEST_ENTRY
        ? new TextEncoder().encode(rewritten)
        : (entry.data ?? new Uint8Array()),
    ),
  );

  const tar = yield* Effect.promise(() => packTar(files));

  return gzipSync(tar, { level: 9 });
});

// Packages grouped so each comes after the packages it installs: a tarball
// links to its dependencies' hashes, so they are packed first.
const dependencyLevels = (
  graph: ReadonlyMap<string, ReadonlyArray<string>>,
) => {
  const names = [...graph.keys()];

  // The next level is every package whose dependencies are all done.
  const from = (
    done: ReadonlySet<string>,
    levels: ReadonlyArray<ReadonlyArray<string>>,
  ): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, PreviewPackError> => {
    if (done.size >= graph.size) return Effect.succeed(levels);
    const pending = Array.filter(names, (name) => !done.has(name));

    const ready = Array.sort(
      Array.filter(pending, (name) =>
        Array.every(graph.get(name) ?? [], (dep) => done.has(dep)),
      ),
      String.Order,
    );

    if (Array.isArrayEmpty(ready)) {
      return Effect.fail(
        PreviewPackError.make({
          message: `Dependency cycle among ${Array.join(pending, ', ')}`,
        }),
      );
    }

    return from(new Set([...done, ...ready]), [...levels, ready]);
  };

  return from(new Set(), []);
};

const readRaw = Effect.fnUntraced(function* (raw: RawTarball) {
  const fs = yield* FileSystem.FileSystem;
  const bytes = yield* fs.readFile(raw.file);
  const entries = yield* unpack(bytes);
  const manifest = yield* manifestOf(raw.file, entries);

  return {
    ...raw,
    bytes,
    name: globalThis.String(manifest.name),
    version: globalThis.String(manifest.version),
    deps: Array.flatMap(INSTALLED, (section) => {
      const deps = manifest[section];

      if (!isJsonRecord(deps)) return [];
      const record: JsonRecord = deps;

      return Record.keys(record);
    }),
  };
});

// Repacks raw `bun pm pack` tarballs into `outDir` for `registry`, in
// dependency order, and describes each, sorted by name.
export const repackAll = Effect.fnUntraced(function* (
  raws: ReadonlyArray<RawTarball>,
  registry: string,
  outDir: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const read = yield* Effect.forEach(raws, readRaw, {
    concurrency: 'unbounded',
  });

  const byName = new Map(Array.map(read, (pkg) => [pkg.name, pkg] as const));

  const graph = new Map(
    Array.map(
      read,
      (pkg) =>
        [
          pkg.name,
          Array.filter(pkg.deps, (dep) => dep !== pkg.name && byName.has(dep)),
        ] as const,
    ),
  );

  const levels = yield* dependencyLevels(graph);
  const links = new Map<string, string>();
  const described: Array<ManifestPackage> = [];

  // Level by level: a level's tarballs link to the ones before it.
  yield* Effect.forEach(
    levels,
    Effect.fnUntraced(function* (level) {
      const inLevel = Array.getSomes(
        Array.map(level, (name) => Option.fromNullishOr(byName.get(name))),
      );

      const packed = yield* Effect.forEach(
        inLevel,
        (pkg) =>
          Effect.gen(function* () {
            const file = tarballFile(pkg.name);
            const bytes = yield* repack(pkg.file, pkg.bytes, links);
            yield* fs.writeFile(path.join(outDir, file), bytes);
            const hash = yield* sha256(bytes);

            return {
              name: pkg.name,
              version: pkg.version,
              dir: pkg.dir,
              group: GROUP.name,
              file,
              sha256: hash,
              size: bytes.byteLength,
            };
          }),
        { concurrency: 'unbounded' },
      );

      for (const entry of packed) {
        links.set(entry.name, tarballUrl(registry, entry.name, entry.sha256));
        described.push(entry);
      }
    }),
    { concurrency: 1, discard: true },
  );

  return Array.sort(
    described,
    Order.mapInput(String.Order, (entry: ManifestPackage) => entry.name),
  );
});

// The manifest `pkg publish` reads, validated by its own schema, and the
// name of the artifact the workflow uploads it under.
export const previewManifest = Effect.fnUntraced(function* (
  packages: ReadonlyArray<ManifestPackage>,
  registry: string,
  head: string,
) {
  const json = yield* Schema.encodeEffect(ManifestJson)({
    version: 1,
    groups: [GROUP],
    registry: String.replace(/\/+$/u, '')(registry),
    head,
    packages,
  });

  const text = `${json}\n`;
  const hash = yield* sha256(new TextEncoder().encode(text));

  return { text, artifact: manifestArtifactName(hash) };
});

// The tarballs `packLocal` wrote (name -> `file:` URL), with the directory
// each package lives in.
export const rawTarballs = Effect.fnUntraced(function* (
  files: Record<string, string>,
) {
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const packages = yield* publishablePackages;

  return Array.getSomes(
    Array.map(packages, (pkg) =>
      Option.map(Record.get(files, pkg.name), (url) => ({
        dir: path.relative(root, pkg.cwd),
        file: String.replace(/^file:/u, '')(url),
      })),
    ),
  );
});

// Builds and packs every publishable package into `outDir` (replaced
// wholesale), with `pkg-manifest.json` for HEAD.
export const packPreview = Effect.fnUntraced(function* (
  outDir: string,
  registry: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const headLine = yield* run('git', ['rev-parse', 'HEAD'], { cwd: root });
  const raw = yield* fs.makeTempDirectoryScoped({ prefix: 'pack-preview-' });
  const packed = yield* packLocal(raw);
  const raws = yield* rawTarballs(packed);
  yield* fs.remove(outDir, { recursive: true, force: true });
  yield* fs.makeDirectory(outDir, { recursive: true });
  const packages = yield* repackAll(raws, registry, outDir);

  const manifest = yield* previewManifest(
    packages,
    registry,
    String.trim(headLine),
  );

  yield* fs.writeFileString(path.join(outDir, MANIFEST_FILE), manifest.text);

  return { packages, artifact: manifest.artifact };
});
