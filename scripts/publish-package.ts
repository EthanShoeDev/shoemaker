// Publishes the package in the current directory unless npm already has its
// version. Each publishable package runs it as its `release:publish` script,
// which turbo orders after `build` and after its dependencies' publishes.
//
// `bun pm pack` resolves catalog:/workspace: specs and runs prepack/postpack
// (publish-manifest.ts swaps in publishConfig); npm then publishes that
// tarball. npm, not `bun publish`, because only npm speaks trusted publishing
// (OIDC), so CI needs no token (oven-sh/bun#15601). Locally it uses your
// `npm login`. npm runs from the tarball's temp directory: inside the repo it
// reads the root devEngines (bun) and refuses with EBADDEVENGINES.
// SHOEMAKER_RELEASE_DRY_RUN=true packs with --dry-run instead, which needs no
// npm auth.
import { Config, Console, Effect, FileSystem, Path, Schema } from 'effect';

import { readJsonObject } from './lib/json.ts';
import { publishStatus, repoRoot } from './lib/packages.ts';
import { run, runInherit, runScript } from './lib/run.ts';

// The name and version npm publishes under.
const PublishedPackage = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
});

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = path.resolve('.');
  const manifest = yield* readJsonObject(path.join(cwd, 'package.json'));
  const pkg = yield* Schema.decodeUnknownEffect(PublishedPackage)(manifest);

  const dryRun = yield* Config.Boolean('SHOEMAKER_RELEASE_DRY_RUN').pipe(
    Config.withDefault(false),
  );

  const status = yield* publishStatus(pkg);

  if (status === 'published') {
    return yield* Console.log(`skip ${pkg.name}@${pkg.version} (on npm)`);
  }

  if (status === 'unclaimed') {
    return yield* Console.log(
      `skip ${pkg.name}@${pkg.version} (not on npm yet; publish it once by hand)`,
    );
  }

  if (dryRun) {
    return yield* runInherit('bun', ['pm', 'pack', '--dry-run'], { cwd });
  }

  const dir = yield* fs.makeTempDirectoryScoped();
  const tarball = path.join(dir, 'package.tgz');
  yield* run('bun', ['pm', 'pack', '--filename', tarball], { cwd });
  const root = yield* repoRoot;
  const npm = path.join(root, 'node_modules', '.bin', 'npm');
  yield* runInherit(npm, ['publish', tarball, '--access', 'public'], {
    cwd: dir,
  });
});

program.pipe(Effect.scoped, runScript);
