import { assert, describe, it } from '@effect/vitest';
import { Array, pipe, Predicate, Record, String } from 'effect';

import { makeContext } from '../../../src/engine/generate.ts';
import { workspaces } from '../../../src/generators/root/workspaces.ts';
import {
  effectFamily,
  NPM_SPEC,
  versionOf,
  versions,
} from '../../../src/versions.ts';
import { jsonOf, record, stringOf, textOf } from '../files.ts';
import { preset, presetNames, render } from './fixtures.ts';

const dependencyFields = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

describe.each(presetNames)('root files (%s preset)', (name) => {
  const config = preset(name);
  const { files, aggregate, byPath, text, json } = render(config);

  it('pins every catalog: spec of every generated package.json', () => {
    const root = json('package.json');
    const catalog = record(record(root.workspaces).catalog);

    const missing = pipe(
      files,
      Array.filter((f) => String.endsWith('package.json')(f.path)),
      Array.flatMap((f) => {
        const manifest = record(jsonOf(f));

        return Array.flatMap(dependencyFields, (field) =>
          pipe(
            Record.toEntries(record(manifest[field])),
            Array.filter(
              ([dep, spec]) => spec === 'catalog:' && !(dep in catalog),
            ),
            Array.map(([dep]) => `${f.path}: ${dep}`),
          ),
        );
      }),
    );

    assert.deepStrictEqual(missing, []);

    for (const [dep, version] of Record.toEntries(catalog)) {
      assert.notStrictEqual(version, 'latest', dep);
    }
  });

  it('keeps the root free of internal workspace dependencies', () => {
    const root = json('package.json');
    assert.strictEqual(Record.keys(root)[0], 'name');
    assert.strictEqual(root.packageManager, 'bun@1.5.0');
    assert.deepStrictEqual(record(root.devEngines).packageManager, {
      name: 'bun',
      version: '1.5.0',
    });

    const internal = Array.flatMap(dependencyFields, (field) =>
      Array.filter(
        Record.toEntries(record(root[field])),
        ([dep, spec]) =>
          spec === 'workspace:*' || String.startsWith(`@${config.scope}/`)(dep),
      ),
    );

    assert.deepStrictEqual(internal, []);
  });

  it('overrides the whole effect family to the effect pin', () => {
    const overrides = record(json('package.json').overrides);

    for (const name of effectFamily) {
      assert.strictEqual(overrides[name], versions.effect, name);
    }

    // An exact version, not a range: a range would let the family drift apart.
    assert.match(stringOf(overrides.effect), /^\d+\.\d+\.\d+$/u);
  });

  it('holds every Alchemy package it installs to the catalog pin, sorted', () => {
    const overrides = record(json('package.json').overrides);
    const catalog = record(record(json('package.json').workspaces).catalog);

    const alchemy = Array.filter(
      Record.keys(catalog),
      (dep) => dep === 'alchemy' || String.startsWith('@alchemy.run/')(dep),
    );

    assert.strictEqual(alchemy.length > 0, config.infra.kind === 'alchemy');

    for (const dep of alchemy) {
      assert.strictEqual(overrides[dep], catalog[dep], dep);
    }

    const names = Record.keys(overrides);
    assert.deepStrictEqual(names, Array.sort(names, String.Order));
  });

  it('holds an Alchemy package the repo added itself to the same release', () => {
    const added = render(config, [
      '@alchemy.run/sql',
      '@distilled.cloud/cloudflare',
      'zod',
    ]).json('package.json');

    const overrides = record(added.overrides);
    const catalog = record(record(added.workspaces).catalog);

    for (const dep of ['@alchemy.run/sql', '@distilled.cloud/cloudflare']) {
      assert.strictEqual(overrides[dep], versionOf(dep), dep);
      assert.strictEqual(catalog[dep], versionOf(dep), dep);
      assert.match(stringOf(overrides[dep]), NPM_SPEC);
    }

    assert.isUndefined(overrides.zod);
  });

  it("catalogs an Effect package the repo added itself at effect's version", () => {
    const added = render(config, [
      '@effect/sql-d1',
      '@effect/platform-browser',
    ]).json('package.json');

    const overrides = record(added.overrides);
    const catalog = record(record(added.workspaces).catalog);

    for (const dep of ['@effect/sql-d1', '@effect/platform-browser']) {
      assert.strictEqual(catalog[dep], versionOf('effect'), dep);
      assert.strictEqual(overrides[dep], catalog[dep], dep);
    }
  });

  it('balances every managed region', () => {
    for (const f of Array.filter(files, (g) => g.strategy === 'managed')) {
      const content = textOf(f);

      const begins = Array.map(
        [...String.matchAll(/shoemaker:begin (\S+)/gu)(content)],
        (m) => m[1],
      );

      const ends = Array.map(
        [...String.matchAll(/shoemaker:end (\S+)/gu)(content)],
        (m) => m[1],
      );

      assert.isAbove(begins.length, 0, f.path);
      assert.deepStrictEqual(begins, ends, f.path);
    }
  });

  it('lists every generated workspace as a vitest project', () => {
    const generatedDirs = Array.sort(
      pipe(
        files,
        Array.map(
          (f) =>
            /^((?:apps|packages)\/[^/]+)\/package\.json$/u.exec(f.path)?.[1],
        ),
        Array.filter(Predicate.isNotUndefined),
      ),
      String.Order,
    );

    const known = Array.sort(
      Array.map(workspaces(makeContext(config)), (w) => w.dir),
      String.Order,
    );

    assert.deepStrictEqual(known, generatedDirs);
    const vitest = text('vitest.config.ts');

    for (const dir of known) {
      // The theme package is CSS only: no tests, so no vitest project.
      if (dir === 'packages/theme') assert.notInclude(vitest, `'${dir}'`);
      else assert.include(vitest, `'${dir}'`);
    }
  });

  it('runs CI in the flake dev shell, not a bun of its own', () => {
    if (!byPath.has('.github/actions/setup/action.yml')) return;
    const setup = text('.github/actions/setup/action.yml');
    assert.include(setup, 'uses: nixbuild/nix-quick-install-action@');
    assert.include(setup, 'uses: nix-community/cache-nix-action@');
    // Every later step, the install included, is in the dev shell.
    assert.match(
      setup,
      /uses: nicknovitski\/nix-develop@[\s\S]*bun install --frozen-lockfile/u,
    );
    assert.notInclude(setup, 'setup-bun');
  });

  it('puts every contributed nix package in the dev shell', () => {
    const flake = text('flake.nix');

    for (const pkg of ['bun', 'nodejs_24', ...aggregate.nixPackages]) {
      assert.match(flake, new RegExp(`^\\s+${pkg}$`, 'mu'));
    }
  });
});

describe('flake.nix description', () => {
  it('escapes what Nix would read as an interpolation or a string end', () => {
    const flake = render({
      ...preset('minimal'),
      description: `uses \${HOME}, "quotes" and \\ backslashes`,
    }).text('flake.nix');

    assert.include(
      flake,
      globalThis.String
        .raw`description = "sample-minimal: uses \${HOME}, \"quotes\" and \\ backslashes";`,
    );
  });
});
