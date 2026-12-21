// Builds and packs every publishable package into .pkg for the preview
// registry, then hands the manifest's artifact name to the workflow, which
// uploads the manifest under it before `pkg publish` (openspec change
// add-preview-packages, design decision 2).
//
//   bun scripts/pack-preview.ts   (or `bun run pack:preview`)
import {
  Config,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  String,
} from 'effect';

import { PREVIEW_REGISTRY, packPreview } from './lib/pack-preview.ts';
import { repoRoot } from './lib/packages.ts';
import { runScript } from './lib/run.ts';

const OUT = '.pkg';

const packAndReport = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;

  const { packages, artifact } = yield* packPreview(
    path.join(root, OUT),
    PREVIEW_REGISTRY,
  );

  yield* Effect.forEach(
    packages,
    Effect.fnUntraced(function* (pkg) {
      const short = String.slice(0, 12)(pkg.sha256);
      yield* Console.log(
        `${pkg.name}@${pkg.version} ${short} ${pkg.size} bytes`,
      );
    }),
    { concurrency: 1, discard: true },
  );

  yield* Console.log(`Manifest artifact name: ${artifact}`);
  const output = yield* Config.option(Config.String('GITHUB_OUTPUT'));

  if (Option.isSome(output)) {
    yield* fs.writeFileString(
      output.value,
      `artifact-name=${artifact}\nregistry=${PREVIEW_REGISTRY}\n`,
      {
        flag: 'a',
      },
    );
  }
});

runScript(packAndReport.pipe(Effect.scoped));
