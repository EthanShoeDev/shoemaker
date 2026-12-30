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
  Effect,
  FileSystem,
  Graph,
  Option,
  Path,
  Record,
  Schema,
  Stream,
  String,
} from 'effect';
import { Digest } from 'effect/crypto';
import { Tar } from 'effect/encoding';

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

interface PackedFile {
  readonly path: string;
  readonly mode: number;
  readonly data: Uint8Array;
}

const unpack = (bytes: Uint8Array) =>
  Stream.make(gunzipSync(bytes)).pipe(
    Stream.pipeThroughChannel(Tar.decode()),
    Stream.filter(({ header }) => header.type === 'File'),
    Stream.mapEffect(({ header: { path, mode }, body }) =>
      body.pipe(
        Stream.mkUint8Array,
        Effect.map((data): PackedFile => ({ path, mode, data })),
      ),
    ),
    Stream.runCollect,
  );

const manifestOf = Effect.fnUntraced(function* (
  file: string,
  files: ReadonlyArray<PackedFile>,
) {
  const manifest = Array.findFirst(
    files,
    (entry) => entry.path === MANIFEST_ENTRY,
  );

  if (Option.isNone(manifest)) {
    return yield* PreviewPackError.make({
      message: `${file} has no ${MANIFEST_ENTRY}`,
    });
  }

  return yield* Schema.decodeEffect(PackageJson)(
    new TextDecoder().decode(manifest.value.data),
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

// Files keep only whether they are executable; `Tar.file` fixes times and
// owners. Entries are sorted and gzip's level set, so the same files give the
// same bytes.
// oxlint-disable-next-line no-bitwise -- a tar mode is a bit field: any execute bit set
const executable = (mode: number) => (mode & 0o111) !== 0;

const repack = Effect.fnUntraced(function* (
  file: string,
  raw: Uint8Array,
  links: ReadonlyMap<string, string>,
) {
  const files = yield* unpack(raw);
  const manifest = yield* manifestOf(file, files);
  const rewritten = yield* renderJson(rewriteDependencies(manifest, links));

  const tar = yield* Stream.fromIterable(
    Array.sortWith(files, (file) => file.path, String.Order),
  ).pipe(
    Stream.map(({ path, mode, data }) =>
      Tar.file(path, path === MANIFEST_ENTRY ? rewritten : data, {
        mode: executable(mode) ? 0o755 : 0o644,
      }),
    ),
    Stream.pipeThroughChannel(Tar.encode()),
    Stream.mkUint8Array,
  );

  return gzipSync(tar, { level: 9 });
});

const readRaw = Effect.fnUntraced(function* (raw: RawTarball) {
  const fs = yield* FileSystem.FileSystem;
  const bytes = yield* fs.readFile(raw.file);
  const files = yield* unpack(bytes);
  const manifest = yield* manifestOf(raw.file, files);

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

  // An edge from each package to the ones that install it.
  const graph = Graph.directed<(typeof read)[number], void>((mutable) => {
    const nodes = new Map(
      Array.map(read, (pkg) => [pkg.name, Graph.addNode(mutable, pkg)]),
    );

    for (const pkg of read) {
      const node = nodes.get(pkg.name);

      for (const dep of pkg.deps) {
        const source = nodes.get(dep);

        if (node !== undefined && source !== undefined && source !== node) {
          Graph.addEdge(mutable, source, node, undefined);
        }
      }
    }
  });

  if (!Graph.isAcyclic(graph)) {
    return yield* PreviewPackError.make({
      message: `Dependency cycle among ${Array.join(
        Array.map(read, ({ name }) => name),
        ', ',
      )}`,
    });
  }

  const links = new Map<string, string>();

  // A tarball links to its dependencies' hashes, so they are packed first.
  const described = yield* Effect.forEach(
    Graph.values(Graph.topo(graph)),
    Effect.fnUntraced(function* (pkg) {
      const file = tarballFile(pkg.name);
      const bytes = yield* repack(pkg.file, pkg.bytes, links);
      yield* fs.writeFile(path.join(outDir, file), bytes);
      const hash = yield* sha256(bytes);
      links.set(pkg.name, tarballUrl(registry, pkg.name, hash));

      return {
        name: pkg.name,
        version: pkg.version,
        dir: pkg.dir,
        group: GROUP.name,
        file,
        sha256: hash,
        size: bytes.byteLength,
      } satisfies ManifestPackage;
    }),
    { concurrency: 1 },
  );

  return Array.sortWith(described, (entry) => entry.name, String.Order);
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
