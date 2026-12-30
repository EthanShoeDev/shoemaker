import { BunServices } from '@effect/platform-bun';
import { assert, beforeAll, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, Record } from 'effect';

import {
  readJsonObject,
  stringRecord,
  writeJson,
} from '../../../scripts/lib/json.ts';
import { packLocal, pinTarballs } from '../../../scripts/lib/pack-local.ts';
import { repoRoot } from '../../../scripts/lib/packages.ts';
import { run } from '../../../scripts/lib/run.ts';
import { renderConfigFile } from '../src/config/render.ts';
import { hasAgentToolingSync, isExpoKind } from '../src/config/schema.ts';
import { writeAgentToolingFixture } from './agent-tooling-fixture.ts';
import { boardInstallTests } from './board-install.ts';
import { presets } from './presets.ts';
import { previewBuildTests } from './preview-builds.ts';
import { writeStackSecretsFixture } from './stack-secrets-fixture.ts';

// Proves generated repos work through the real CLI path, against locally
// packed packages: write shoemaker.config.ts -> `shoemaker sync` -> bun
// install -> every check the generated repo defines -> `sync --check` must
// report no drift. Samples stay in .e2e/<preset> for inspection.
//
// Never runs infra:*: alchemy creates state stores even on a plan.

const PACK_TIMEOUT = 300_000;
const PRESET_TIMEOUT = 600_000;

const layout = Effect.gen(function* () {
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const out = path.join(root, '.e2e');

  return {
    out,
    cli: path.join(root, 'packages/cli/src/bin.ts'),
    overridesFile: path.join(out, 'version-overrides.json'),
  };
});

// Packs once for every preset; the tests read the tarball map back from disk.
beforeAll(
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { out, overridesFile } = yield* layout;
      yield* fs.remove(out, { recursive: true, force: true });
      const overrides = yield* packLocal(path.join(out, 'packs'));
      yield* writeJson(overridesFile, overrides);
    }).pipe(Effect.provide(BunServices.layer)),
  PACK_TIMEOUT,
);

// Preview builds (scripts/pack-preview.ts) from the tarballs packed above.
previewBuildTests(layout);

// shoemaker-board installed into a host, from the tarball packed above.
boardInstallTests(layout);

// Packages a preset's repo depends on before its first sync, as a repo that
// added them by hand does.
const PRESET_DEPENDENCIES: Partial<
  Record<keyof typeof presets, ReadonlyArray<string>>
> = { wiki: ['shoemaker-board'] };

const checkPreset = Effect.fnUntraced(function* (name: keyof typeof presets) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { out, cli, overridesFile } = yield* layout;
  const config = presets[name];
  const overridesJson = yield* readJsonObject(overridesFile);
  const overrides = stringRecord(overridesJson);
  const env = { SHOEMAKER_VERSION_OVERRIDES: overridesFile };
  const dir = path.join(out, name);

  yield* fs.makeDirectory(dir, { recursive: true });
  const configText = yield* renderConfigFile(config);
  yield* fs.writeFileString(path.join(dir, 'shoemaker.config.ts'), configText);

  const dependencies = PRESET_DEPENDENCIES[name] ?? [];

  if (dependencies.length > 0)
    yield* writeJson(path.join(dir, 'package.json'), {
      // As `bun add` writes them, from the tarballs packed above.
      devDependencies: Record.fromEntries(
        Array.map(dependencies, (dependency) => [
          dependency,
          overrides[dependency] ?? '',
        ]),
      ),
    });

  // The manifest written above has no baseline: merge into it.
  yield* run(
    'bun',
    [
      cli,
      'sync',
      '--allow-dirty',
      ...(dependencies.length > 0 ? ['--force', 'package.json'] : []),
    ],
    { cwd: dir, env },
  );
  yield* pinTarballs(path.join(dir, 'package.json'), overrides);
  yield* run('git', ['init', '-q'], { cwd: dir });
  yield* run('bun', ['install'], { cwd: dir, env });

  // A repo's own servers and skill, published as AGENTS.md says; the root
  // lint check below then runs agents:check over them.
  if (hasAgentToolingSync(config)) {
    yield* writeAgentToolingFixture(dir);
    yield* run('bun', ['run', 'agents:sync'], { cwd: dir, env });
  }

  // A script reading prod in-process, which the checks below typecheck and
  // lint in a repo that only uses secrets.
  if (name === 'secrets-only') yield* writeStackSecretsFixture(dir);
  yield* run('git', ['add', '-A'], { cwd: dir });

  yield* config.taskRunner === 'turbo'
    ? run(
        'bunx',
        [
          'turbo',
          'run',
          'lint:check',
          '//#lint:check:root',
          'typecheck',
          'test',
          'build',
          '--continue',
        ],
        { cwd: dir, env: { ...env, TURBO_TELEMETRY_DISABLED: '1' } },
      )
    : run(
        'bunx',
        [
          'nx',
          'run-many',
          '-t',
          'lint:check',
          'typecheck',
          'test',
          'build',
          '--outputStyle=static',
        ],
        { cwd: dir, env: { ...env, NX_DAEMON: 'false', NX_NO_CLOUD: 'true' } },
      );
  yield* run('bun', ['run', 'test'], { cwd: dir, env });

  // lint:check ran wiki:check; the site builds into the ignored dist/.
  if (config.wiki !== undefined)
    yield* run('bun', ['run', 'wiki:build'], { cwd: dir, env });

  // No check above runs Metro, so a Babel the Expo presets refuse (hoisted
  // from a web app) only shows when an Expo app bundles, and an Effect UI
  // native app's Vite pre-bundle only runs in a release export.
  for (const app of config.apps) {
    if (!isExpoKind(app.kind)) continue;
    yield* run(
      'bunx',
      [
        'expo',
        'export',
        '--platform',
        'android',
        '--output-dir',
        path.join(out, `${name}-${app.name}-bundle`),
      ],
      { cwd: path.join(dir, 'apps', app.name), env },
    );
  }

  yield* run('bun', [cli, 'sync', '--check', '--allow-dirty'], {
    cwd: dir,
    env,
  });
  // A fresh repo passes its checks as generated: none of them may write a
  // file (as `nix fmt` once did with an unlocked flake).
  const changed = yield* run('git', ['diff', '--name-only'], { cwd: dir });

  const added = yield* run(
    'git',
    ['ls-files', '--others', '--exclude-standard'],
    { cwd: dir },
  );

  assert.strictEqual(`${changed}${added}`, '');
});

// Concurrent: each preset has a folder of its own.
describe.concurrent('generated repos install and pass their own checks', () => {
  for (const name of Record.keys(presets)) {
    it.live(
      name,
      () => checkPreset(name).pipe(Effect.provide(BunServices.layer)),
      PRESET_TIMEOUT,
    );
  }
});
