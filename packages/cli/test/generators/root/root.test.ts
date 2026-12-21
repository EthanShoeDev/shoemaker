import { assert, describe, it } from '@effect/vitest';
import { Array, pipe, Predicate, Record, String } from 'effect';

import {
  hasAgentToolingSync,
  defaultConfig,
  hasEffectUi,
  type ShoemakerConfig,
} from '../../../src/config/schema.ts';
import { makeContext } from '../../../src/engine/generate.ts';
import type { FileStrategy } from '../../../src/engine/types.ts';
import { profileOf } from '../../../src/generators/infra/profile.ts';
import { alchemyProviders } from '../../../src/generators/infra/target.ts';
import { MCP_SOURCE } from '../../../src/generators/root/agent-tooling.ts';
import { CLOUDFLARE_OBSERVABILITY_MCP } from '../../../src/generators/root/mcp.ts';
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
  const { files, aggregate, byPath, file, text, json } = render(config);

  it('emits every repo-wide file with its sync strategy', () => {
    const expected: ReadonlyArray<readonly [string, FileStrategy]> = [
      ['package.json', 'json-merge'],
      ['tsconfig.json', 'owned'],
      ['oxlint.config.ts', 'managed'],
      ['oxfmt.config.ts', 'managed'],
      ['knip.ts', 'managed'],
      ['.jscpd.json', 'owned'],
      ['vitest.config.ts', 'owned'],
      ['flake.nix', 'managed'],
      ['.envrc', 'managed'],
      ['.gitignore', 'managed'],
      ['README.md', 'seed'],
      ['AGENTS.md', 'managed'],
      ['CLAUDE.md', 'owned'],
      ['.vscode/settings.json', 'owned'],
      ['.vscode/extensions.json', 'owned'],
    ];

    for (const [path, strategy] of expected) {
      assert.strictEqual(file(path).strategy, strategy, path);
    }
  });

  it('typechecks and lints every root folder, leaving packages to themselves', () => {
    const tsconfig = text('tsconfig.json');
    assert.include(tsconfig, '"include": ["**/*"]');
    assert.include(
      tsconfig,
      '"exclude": ["apps", "packages", "tmp", "dist", "coverage"]',
    );
    const scripts = record(json('package.json').scripts);

    for (const name of ['oxlint:check', 'oxlint:fix']) {
      const script = stringOf(scripts[name]);
      assert.include(script, "--ignore-pattern 'apps/**'", name);
      assert.include(script, "--ignore-pattern 'packages/**'", name);
      assert.isTrue(String.endsWith(' .')(script), name);
    }
  });

  it('tells agents coverage is automatic and the tooling never moves their files', () => {
    if (!config.features.agents) return;
    const agents = text('AGENTS.md');
    assert.include(agents, 'a new folder');
    assert.include(agents, 'bun run ts-coverage:check');
    assert.include(agents, 'never\nmove or rename one to fit the tooling');
    assert.include(agents, 'say so before working around it');
    assert.include(agents, '`unmanaged`');
  });

  it('gitignores the reference repos cloned into .external/', () => {
    assert.include(text('.gitignore'), '\n.external/\n');
  });

  it('emits optional files only when their feature is chosen', () => {
    assert.strictEqual(
      byPath.has('.github/workflows/ci.yml'),
      config.ci === 'github',
    );
    assert.strictEqual(
      byPath.has('.changeset/config.json'),
      config.features.changesets,
    );
    assert.strictEqual(
      byPath.has('bunfig.toml'),
      Array.some(config.apps, (app) => app.kind === 'expo'),
    );
  });

  it('gives agents the Cloudflare observability MCP server when the Stack registers Cloudflare', () => {
    const cloudflare = alchemyProviders(config).includes('cloudflare');

    // With agent tooling sync, Rulesync writes .mcp.json from
    // .rulesync/mcp.jsonc (agent-tooling.test.ts).
    if (hasAgentToolingSync(config)) {
      assert.isFalse(byPath.has('.mcp.json'));
      assert.strictEqual(
        String.includes(CLOUDFLARE_OBSERVABILITY_MCP)(text(MCP_SOURCE)),
        cloudflare,
      );

      return;
    }

    assert.strictEqual(byPath.has('.mcp.json'), cloudflare);

    if (!cloudflare) return;
    assert.strictEqual(file('.mcp.json').strategy, 'json-merge');
    assert.deepStrictEqual(json('.mcp.json'), {
      mcpServers: {
        'cloudflare-observability': {
          type: 'http',
          url: CLOUDFLARE_OBSERVABILITY_MCP,
        },
      },
    });
    assert.isFalse(
      render({
        ...config,
        features: { ...config.features, agents: false },
      }).byPath.has('.mcp.json'),
    );
  });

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

  it('writes .envrc as one dev-shell region holding use flake and the profile', () => {
    const profile = profileOf(config);
    assert.strictEqual(
      text('.envrc'),
      `# shoemaker:begin dev-shell\nuse flake\n${
        profile === undefined
          ? ''
          : `# The alchemy profile this repo deploys with (infra.profile).\nexport ALCHEMY_PROFILE=${profile}\n`
      }# shoemaker:end dev-shell\n`,
    );
  });

  it('tells agents never to get past the profile guard', () => {
    const profile = profileOf(config);
    const rule = `Alchemy runs only under the \`${profile ?? ''}\` profile`;

    if (profile === undefined)
      assert.notInclude(text('AGENTS.md'), 'Alchemy runs only under');
    else assert.include(text('AGENTS.md'), rule);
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

  it('tests and builds through the task runner in CI, cached', () => {
    if (!byPath.has('.github/workflows/ci.yml')) return;
    const ci = text('.github/workflows/ci.yml');
    assert.notInclude(ci, 'bun run test');
    assert.include(
      ci,
      config.taskRunner === 'nx'
        ? 'bunx nx affected -t test build'
        : 'bunx turbo run test build --affected',
    );
    assert.include(ci, 'actions/cache@');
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

describe('knip config', () => {
  it("lists an Effect UI app's entries and the devtools' peer, with a reason", () => {
    const full = render(preset('full')).text('knip.ts');
    assert.match(
      full,
      /'apps\/site': \{\n\s+entry: \['src\/entry\.client\.ts', 'src\/entry\.server\.ts'\],\n\s+\/\/ .+\n\s+ignoreDependencies: \['@effect\/platform-node'\],/u,
    );
  });
});

describe('lint config flags', () => {
  it('derives framework flags from the apps', () => {
    const web = render(preset('web')).text('oxlint.config.ts');
    assert.include(web, 'tanstackRouter: true');
    assert.include(web, 'web: true');
    const minimal = render(preset('minimal')).text('oxlint.config.ts');
    assert.notInclude(minimal, 'react: true');
    assert.include(minimal, "scope: 'sample-minimal'");
  });

  it('never passes the retired varlock option', () => {
    for (const name of ['minimal', 'web', 'full'] as const) {
      assert.notInclude(
        render(preset(name)).text('oxlint.config.ts'),
        'varlock',
      );
    }
  });
});

describe('AGENTS.md and README.md secrets rules', () => {
  it('document Config, bun run shell, Infisical.Secret and the Infisical UI', () => {
    const rendered = render(preset('web'));
    const agents = rendered.text('AGENTS.md');
    assert.include(agents, '`infra/infisical.ts`');
    assert.include(agents, '`~/.alchemy`');
    assert.include(agents, '`Config`');
    assert.include(agents, '`bun run shell --stage <stage> -- <command>`');
    assert.include(
      agents,
      "`StackSecrets.layer({ stage: 'prod', require: [...] })`",
    );
    assert.include(agents, 'Never wrap an Effect script in `bun run shell`');
    assert.include(agents, '`StackSecrets.at(stage)`');
    assert.include(agents, '`Infisical.Secret`');
    assert.include(agents, 'Infisical UI');
    assert.include(agents, "`Secret.redacted('NAME', { description })`");
    assert.include(agents, '`yield* DatabaseUrl`');
    assert.include(agents, 'root `secrets.ts`');
    assert.include(agents, '`bun run secrets:check --stage <stage>`');
    assert.include(agents, '`bun run secrets:set NAME --stage <stage> < file`');
    assert.include(agents, 'never `echo` it');
    assert.include(agents, "`filledBy: 'stack'`");
    assert.include(agents, '`Secret.nameOf(BoardToken)`');
    assert.include(agents, "pass the resource's `Output` in that");
    assert.include(agents, 'The module that reads it owns the');
    assert.include(agents, 'Never add a central secrets file beyond');
    assert.include(agents, 'under the name\n    that reader expects');
    const readme = rendered.text('README.md');
    assert.include(readme, '`infra/infisical.ts`');
    assert.include(readme, '`bun run shell --stage <stage> -- <command>`');
    assert.include(readme, '`StackSecrets.layer`');
  });

  it('README shows the guarded direnv line and what it exposes', () => {
    const web = preset('web');
    const readme = render(web).text('README.md');
    assert.include(readme, 'direnv_load node_modules/.bin/alchemy-shell');
    assert.include(readme, '--timeout 5s');
    assert.include(readme, '--only NAME_ONE,NAME_TWO -- direnv dump ||');
    assert.include(readme, 'log_error');
    assert.include(readme, 'unmasked');
    assert.include(readme, 'coding agents included');
    assert.include(readme, 'deploys included');
    assert.notInclude(render(web).text('.envrc'), 'alchemy-shell');

    const withProfile =
      web.infra.kind === 'alchemy'
        ? { ...web, infra: { ...web.infra, profile: 'personal' } }
        : web;

    assert.include(
      render(withProfile).text('README.md'),
      'alchemy-shell --profile personal --stage dev',
    );
    assert.notInclude(
      render(preset('minimal')).text('README.md'),
      'direnv_load',
    );
  });
});

describe('Effect UI apps', () => {
  const withApps = (apps: ShoemakerConfig['apps']): ShoemakerConfig => ({
    ...defaultConfig('sample-ui'),
    apps,
  });

  it('override Effect UI packages with the effect family', () => {
    for (const kind of ['effect-ui', 'effect-ui-native'] as const) {
      const overrides = record(
        render(withApps([{ name: 'app', kind }])).json('package.json')
          .overrides,
      );

      for (const name of ['@effect/ui-devtools', '@effect/ui-native'])
        assert.strictEqual(overrides[name], versions.effect, kind);
      // Effect UI ships in effect: no snapshot is pinned.
      assert.notProperty(overrides, '@effect/ui');
      assert.notProperty(overrides, '@effect/ui-kit');
      // Sorted with the effect family, as bun writes it back.
      const names = Record.keys(overrides);
      assert.deepStrictEqual(names, Array.sort(names, String.Order));
    }
  });

  it('sort Tailwind classes against the first web app stylesheet', () => {
    for (const kind of ['effect-ui', 'tanstack-start'] as const) {
      const rendered = render(withApps([{ name: 'site', kind }]));
      assert.include(
        rendered.text('oxfmt.config.ts'),
        "tailwindStylesheet: './apps/site/src/styles.css'",
        kind,
      );
      assert.include(
        rendered.json('.vscode/extensions.json').recommendations,
        'bradlc.vscode-tailwindcss',
        kind,
      );
    }

    const native = render(
      withApps([{ name: 'app', kind: 'effect-ui-native' }]),
    );

    assert.notInclude(native.text('oxfmt.config.ts'), 'tailwindStylesheet');
  });

  it('carry their rendering in the workspace list', () => {
    const config = withApps([
      { name: 'site', kind: 'effect-ui' },
      { name: 'app', kind: 'effect-ui', rendering: 'spa' },
      { name: 'mobile', kind: 'effect-ui-native' },
    ]);

    assert.deepStrictEqual(
      pipe(
        workspaces(makeContext(config)),
        Array.filter((w) => String.startsWith('apps/')(w.dir)),
        Array.map((w) => [w.dir, w.rendering]),
      ),
      [
        ['apps/site', 'ssr'],
        ['apps/app', 'spa'],
        ['apps/mobile', undefined],
      ],
    );
  });

  it('give knip the entries and devtools dependency it cannot see', () => {
    const knip = render(
      withApps([
        { name: 'site', kind: 'effect-ui' },
        { name: 'app', kind: 'effect-ui', rendering: 'spa' },
      ]),
    ).text('knip.ts');

    assert.match(
      knip,
      /'apps\/site': \{\n\s+entry: \['src\/entry\.client\.ts', 'src\/entry\.server\.ts'\],\n\s+\/\/ .+\n\s+ignoreDependencies: \['@effect\/platform-node'\],/u,
    );
    assert.match(
      knip,
      /'apps\/app': \{\n\s+entry: \['src\/main\.ts'\],\n\s+\/\/ .+\n\s+ignoreDependencies: \['@effect\/platform-node'\],/u,
    );
  });

  it('tell knip why the native app keeps dependencies nothing imports', () => {
    const knip = render(
      withApps([{ name: 'mobile', kind: 'effect-ui-native' }]),
    ).text('knip.ts');

    const [, block = ''] = String.split(knip, "'apps/mobile'");
    assert.include(block, "entry: ['src/main.ts'],");

    for (const name of [
      'react',
      'expo-dev-client',
      'vite',
      'flow-remove-types',
      'sucrase',
    ]) {
      assert.match(block, new RegExp(`\\n\\s+'${name}',`, 'u'), name);
    }

    // One reason above each group of dependencies.
    assert.lengthOf(String.split(block, 'ignoreDependencies'), 2);
    assert.include(block, "// React Native's peer; the app never loads it.");
  });

  it('give the Cloudflare Worker to knip as an entry', () => {
    const knip = render({
      ...withApps([{ name: 'site', kind: 'effect-ui' }]),
      infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
    }).text('knip.ts');

    assert.include(knip, "'src/worker.ts'");
    assert.include(knip, "ignoreUnresolved: ['#server'],");
  });

  it('turn on the effectUi lint flag for either kind', () => {
    for (const kind of ['effect-ui', 'effect-ui-native'] as const) {
      assert.include(
        render(withApps([{ name: 'app', kind }])).text('oxlint.config.ts'),
        'effectUi: true',
        kind,
      );
    }

    assert.notInclude(
      render(withApps([{ name: 'web', kind: 'tanstack-start' }])).text(
        'oxlint.config.ts',
      ),
      'effectUi',
    );
  });

  it('point agents at the guide each app installs, only when there is one', () => {
    const agents = render(
      withApps([
        { name: 'site', kind: 'effect-ui' },
        { name: 'mobile', kind: 'effect-ui-native' },
      ]),
    ).text('AGENTS.md');

    assert.include(agents, '<!-- shoemaker:begin effect-ui -->');
    assert.include(agents, 'Building user\n  interfaces with `effect/ui`');
    assert.include(agents, '`apps/site/node_modules/effect/AGENTS.md`');
    assert.include(agents, '`apps/mobile/node_modules/effect/AGENTS.md`');
    assert.notInclude(agents, '@effect/ui/');

    for (const name of presetNames) {
      if (!hasEffectUi(preset(name))) {
        assert.notInclude(render(preset(name)).text('AGENTS.md'), 'Effect UI');
      }
    }

    assert.notInclude(
      render(withApps([{ name: 'web', kind: 'tanstack-start' }])).text(
        'AGENTS.md',
      ),
      'Effect UI',
    );
  });

  it('turn on the web lint flag for the web kind only', () => {
    assert.include(
      render(withApps([{ name: 'site', kind: 'effect-ui' }])).text(
        'oxlint.config.ts',
      ),
      'web: true',
    );

    const native = render(
      withApps([{ name: 'mobile', kind: 'effect-ui-native' }]),
    ).text('oxlint.config.ts');

    assert.notInclude(native, 'web: true');
    // No React components of its own: the react rules stay off.
    assert.notInclude(native, 'react: true');
  });
});
