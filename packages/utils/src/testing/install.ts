import { assert } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Path,
  Record,
  Schema,
  Stream,
  String,
} from 'effect';
import { ChildProcess } from 'effect/process';

export const INSTALL_TIMEOUT = 120_000;

const Specs = Schema.Record(Schema.String, Schema.String);

const Manifest = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  type: Schema.String,
  dependencies: Schema.optional(Specs),
  optionalDependencies: Schema.optional(Specs),
  peerDependencies: Schema.optional(Specs),
  // A key, never `undefined`: the manifest is written back as JSON.
  peerDependenciesMeta: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Struct({ optional: Schema.Boolean })),
  ),
});

const ManifestJson = Schema.fromJsonString(Manifest);

const RootJson = Schema.fromJsonString(
  Schema.Struct({ workspaces: Schema.Struct({ catalog: Specs }) }),
);

const Json = Schema.fromJsonString(Schema.Json);

const isWorkspace = String.startsWith('workspace:');

const published = (specs: typeof Specs.Type | undefined) =>
  Record.map(specs ?? {}, (spec, name) =>
    isWorkspace(spec) ? `file:../${name}` : spec,
  );

// What `bun install` puts in a new project that depends on the packages, and
// on `beside` at the versions this repo's catalog pins. The published manifests
// alone decide it, so the packages are those manifests: packing swaps
// package.json in place, which other tests read at the same time. A workspace
// package they need is one of them.
export const installed = Effect.fnUntraced(function* (options: {
  readonly manifests: Array.NonEmptyReadonlyArray<string>;
  readonly beside: ReadonlyArray<string>;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();

  // Each manifest is packages/<name>/package.json.
  const { catalog } = (yield* Effect.flatMap(
    fs.readFileString(
      path.resolve(path.dirname(options.manifests[0]), '../../package.json'),
    ),
    Schema.decodeEffect(RootJson),
  )).workspaces;

  const beside = Record.fromIterableWith(options.beside, (name) => {
    const version = catalog[name];
    assert.isDefined(version, `${name} is not in the catalog`);

    return [name, version];
  });

  const write = Effect.fnUntraced(function* (
    dir: string,
    content: Schema.Json,
  ) {
    const text = yield* Schema.encodeEffect(Json)(content);
    yield* fs.makeDirectory(path.join(root, dir), { recursive: true });
    yield* fs.writeFileString(path.join(root, dir, 'package.json'), text);
  });

  const names = yield* Effect.forEach(
    options.manifests,
    Effect.fnUntraced(function* (file) {
      const manifest = yield* Effect.flatMap(
        fs.readFileString(file),
        Schema.decodeEffect(ManifestJson),
      );

      const resolved = {
        ...manifest,
        dependencies: published(manifest.dependencies),
        optionalDependencies: published(manifest.optionalDependencies),
        peerDependencies: published(manifest.peerDependencies),
      };

      assert.isFalse(
        Array.some(
          [
            ...Record.values(resolved.dependencies),
            ...Record.values(resolved.optionalDependencies),
            ...Record.values(resolved.peerDependencies),
          ],
          String.startsWith('catalog:'),
        ),
        'a spec only this repo can resolve',
      );
      yield* write(manifest.name, resolved);

      return manifest.name;
    }),
    { concurrency: 1 },
  );

  yield* write('project', {
    name: 'project',
    private: true,
    dependencies: {
      ...Record.fromIterableWith(names, (name) => [name, `file:../${name}`]),
      ...beside,
    },
  });
  const project = path.join(root, 'project');

  const handle = yield* ChildProcess.make(
    'bun',
    ['install', '--ignore-scripts', '--linker=hoisted', '--prefer-offline'],
    { cwd: project },
  );

  const [output, code] = yield* Effect.all(
    [handle.all.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
    { concurrency: 2 },
  );

  assert.strictEqual(Number(code), 0, output);
  const modules = path.join(project, 'node_modules');
  const found = yield* fs.readDirectory(modules);

  const scoped = yield* Effect.forEach(
    Array.filter(found, String.startsWith('@')),
    (scope) =>
      Effect.map(
        fs.readDirectory(path.join(modules, scope)),
        Array.map((name) => `${scope}/${name}`),
      ),
    { concurrency: 1 },
  );

  return [...found, ...Array.flatten(scoped)];
}, Effect.scoped);
