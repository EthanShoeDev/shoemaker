import {
  Array,
  Config,
  Effect,
  FileSystem,
  Path,
  Predicate,
  Schedule,
  String,
} from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';

import { readJsonObject } from './json.ts';

export const repoRoot = Effect.gen(function* () {
  const path = yield* Path.Path;

  return path.resolve(import.meta.dirname, '../..');
});

// Workspace packages that go to npm (every one not marked private). Publish
// order is turbo's job (`^build`, `^release:publish`), so none is kept here.
export const publishablePackages = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const dirs = yield* fs.readDirectory(path.join(root, 'packages'));

  const found = yield* Effect.forEach(
    Array.sort(dirs, String.Order),
    (dir) =>
      Effect.gen(function* () {
        const cwd = path.join(root, 'packages', dir);
        const manifestPath = path.join(cwd, 'package.json');

        if (!(yield* fs.exists(manifestPath))) return undefined;
        const manifest = yield* readJsonObject(manifestPath);

        if (manifest.private === true) return undefined;

        return {
          cwd,
          name: globalThis.String(manifest.name),
          version: globalThis.String(manifest.version),
        };
      }),
    { concurrency: 1 },
  );

  return Array.filter(found, Predicate.isNotUndefined);
});

// The registry answers 404 for a name or version it has never seen. Anything
// but that or 200 is no answer, so it fails rather than read as unpublished.
export const onNpm = Effect.fnUntraced(function* (path: string) {
  const npm = (yield* HttpClient.HttpClient).pipe(
    HttpClient.retryTransient({
      times: 3,
      schedule: Schedule.exponential('500 millis'),
    }),
  );

  const response = yield* npm.get(`https://registry.npmjs.org/${path}`);

  if (response.status === 404) return false;

  yield* HttpClientResponse.filterStatus(response, (status) => status === 200);

  return true;
});

// CI publishes through npm trusted publishing (OIDC), which can only publish
// to a package that already exists and names this repo as a trusted
// publisher. A name npm has never seen is `unclaimed` there: its first
// version goes out by hand (scripts/release.ts).
export const publishStatus = Effect.fnUntraced(function* (pkg: {
  readonly name: string;
  readonly version: string;
}) {
  if (yield* onNpm(`${pkg.name}/${pkg.version}`)) return 'published' as const;
  const ci = yield* Config.Boolean('CI').pipe(Config.withDefault(false));

  if (ci && !(yield* onNpm(pkg.name))) return 'unclaimed' as const;

  return 'pending' as const;
});
