import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, String } from 'effect';

import { CONFIG_PATH, loadConfig } from '../../src/config/load.ts';
import { renderConfigFile } from '../../src/config/render.ts';
import {
  ciDeployProblem,
  type InfraCi,
  defaultConfig,
  hasTheme,
  type ShoemakerConfig,
} from '../../src/config/schema.ts';
import { formatContent } from '../../src/engine/format.ts';

const full: ShoemakerConfig = {
  ...defaultConfig('acme-app'),
  scope: 'acme',
  description: 'Ethan\'s "acme" app \\ with escapes',
  apps: [
    { name: 'web', kind: 'tanstack-start', api: 'api' },
    { name: 'api', kind: 'effect-api' },
    {
      name: 'mobile',
      kind: 'expo',
      androidRelease: { package: 'com.example.mobile' },
    },
    {
      name: 'site',
      kind: 'effect-ui',
      rendering: 'spa',
      domain: 'example.com',
    },
    { name: 'worker', kind: 'effect-api', runtime: 'bun' },
  ],
  packages: [
    { name: 'domain', kind: 'library' },
    { name: 'frontend', kind: 'frontend', api: 'api' },
  ],
  taskRunner: 'nx',
  secrets: 'infisical',
  infra: {
    kind: 'alchemy',
    deploy: 'aws',
    state: 'aws',
    providers: ['aws', 'github'],
    infisicalProject: '178d6d14-d2ba-467d-9f5f-b1a4773d36c2',
  },
  features: { changesets: true, agents: true, vscode: false },
  nixPackages: [
    'postgresql_17',
    'redis',
    'imagemagick',
    'ffmpeg-full',
    'google-cloud-sdk',
  ],
  unmanaged: ['apps/web/src/routes/index.tsx'],
};

const roundTrip = (config: ShoemakerConfig) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* fs.makeTempDirectoryScoped();
    const configText = yield* renderConfigFile(config);
    yield* fs.writeFileString(path.join(dir, CONFIG_PATH), configText);

    return yield* loadConfig(dir);
  });

describe('shoemaker.config.ts', () => {
  it.effect('render -> load round-trips', () =>
    Effect.gen(function* () {
      const roundTrippedFull = yield* roundTrip(full);
      assert.deepStrictEqual(roundTrippedFull, full);
      const roundTrippedDefault = yield* roundTrip(defaultConfig('x'));
      assert.deepStrictEqual(roundTrippedDefault, defaultConfig('x'));
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('round-trips CI deploys', () =>
    Effect.gen(function* () {
      const deployed: ShoemakerConfig = {
        ...full,
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'cloudflare',
          profile: 'work',
          ci: { repository: 'EthanShoeDev/acme-app', previews: false },
        },
      };

      const loaded = yield* roundTrip(deployed);
      assert.deepStrictEqual(loaded, deployed);

      // A repo with its own CI keeps the credentials stack.
      const ownCi: ShoemakerConfig = {
        ...deployed,
        apps: [],
        packages: [],
        ci: 'none',
      };

      const ownCiLoaded = yield* roundTrip(ownCi);
      assert.deepStrictEqual(ownCiLoaded, ownCi);
      const text = yield* renderConfigFile(deployed);
      const formatted = yield* formatContent(CONFIG_PATH, text);
      assert.strictEqual(formatted, text);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      'with nothing to deploy',
      'none',
      'cloudflare',
      'github',
      "needs infra.deploy 'cloudflare' or 'aws'",
    ],
    [
      'with local state',
      'cloudflare',
      'local',
      'github',
      'need a remote state store',
    ],
    [
      'with Postgres state and no secrets manager',
      'cloudflare',
      'postgres',
      'github',
      "needs secrets: 'infisical'",
    ],
  ] as const)('rejects CI deploys %s', ([, deploy, state, ci, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        roundTrip({
          ...full,
          secrets: 'none',
          ci,
          apps: [],
          packages: [],
          infra: {
            kind: 'alchemy',
            deploy,
            state,
            ci: { repository: 'EthanShoeDev/acme-app' },
          },
        }),
      );

      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('validates secrets backend requirements', () =>
    Effect.gen(function* () {
      const withoutAlchemy = yield* Effect.flip(
        roundTrip({
          ...defaultConfig('x'),
          secrets: 'infisical',
          infra: { kind: 'none' },
        }),
      );

      assert.include(withoutAlchemy.message, 'infra.kind');
      assert.include(withoutAlchemy.message, "deploy: 'none'");

      const withLocalState = yield* Effect.flip(
        roundTrip({
          ...defaultConfig('x'),
          secrets: 'infisical',
          infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
        }),
      );

      assert.include(withLocalState.message, 'infra.state');
      assert.include(withLocalState.message, 'cloudflare');
      assert.include(withLocalState.message, 'aws');
      assert.include(withLocalState.message, 'postgres');

      const secretsOnlyLocal: ShoemakerConfig = {
        ...defaultConfig('x'),
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'none', state: 'local' },
      };

      const localLoaded = yield* roundTrip(secretsOnlyLocal);
      assert.deepStrictEqual(localLoaded, secretsOnlyLocal);

      const secretsOnly: ShoemakerConfig = {
        ...defaultConfig('x'),
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' },
      };

      const loaded = yield* roundTrip(secretsOnly);
      assert.deepStrictEqual(loaded, secretsOnly);

      const postgres: ShoemakerConfig = {
        ...defaultConfig('x'),
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'none', state: 'postgres' },
      };

      const postgresLoaded = yield* roundTrip(postgres);
      assert.deepStrictEqual(postgresLoaded, postgres);

      const postgresCi: ShoemakerConfig = {
        ...defaultConfig('x'),
        secrets: 'infisical',
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'postgres',
          ci: { repository: 'EthanShoeDev/acme-app' },
        },
      };

      const postgresCiLoaded = yield* roundTrip(postgresCi);
      assert.deepStrictEqual(postgresCiLoaded, postgresCi);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect(
    'fails with RetiredSecretsManager on varlock or secretspec before decoding',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        for (const retired of ['varlock', 'secretspec'] as const) {
          const dir = yield* fs.makeTempDirectoryScoped();
          yield* fs.writeFileString(
            path.join(dir, CONFIG_PATH),
            `export default { name: 'old', secrets: '${retired}' };\n`,
          );
          const error = yield* Effect.flip(loadConfig(dir));
          assert.strictEqual(
            error._tag,
            'shoemaker/config/load/RetiredSecretsManager',
          );
          assert.include(error.message, 'secrets');
          assert.include(error.message, "'infisical' | 'none'");
          assert.include(error.message, 'migration steps');
        }
      }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('fails a Foldkit app as an unknown kind', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();

      const configText = yield* renderConfigFile({
        ...defaultConfig('old'),
        apps: [{ name: 'site', kind: 'effect-ui' }],
      });

      yield* fs.writeFileString(
        path.join(dir, CONFIG_PATH),
        String.replace("kind: 'effect-ui'", "kind: 'foldkit'")(configText),
      );
      const error = yield* Effect.flip(loadConfig(dir));
      assert.strictEqual(error._tag, 'shoemaker/config/load/ConfigError');
      assert.include(error.message, '["apps"][0]["kind"]');
      assert.include(error.message, '"effect-ui"');
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('accepts Effect UI apps with their options', () =>
    Effect.gen(function* () {
      const config: ShoemakerConfig = {
        ...full,
        apps: [
          {
            name: 'site',
            kind: 'effect-ui',
            rendering: 'spa',
            domain: 'example.com',
          },
          { name: 'docs', kind: 'effect-ui', domain: 'docs.example.com' },
          {
            name: 'mobile',
            kind: 'effect-ui-native',
            androidRelease: { package: 'dev.example.mobile' },
          },
        ],
        packages: [],
      };

      const loaded = yield* roundTrip(config);
      assert.deepStrictEqual(loaded, config);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.each([
    [
      'an Effect UI web app and a TanStack Start app share',
      ['effect-ui', 'tanstack-start'],
      true,
    ],
    [
      'an Effect UI web app and an Effect UI native app do not share',
      ['effect-ui', 'effect-ui-native'],
      false,
    ],
    [
      'an Effect UI native app and an Expo app do not share',
      ['effect-ui-native', 'expo'],
      false,
    ],
  ] as const)('%s a theme', (_, kinds, shared) => {
    const apps = Array.map(kinds, (kind, index) => ({
      name: `app-${index}`,
      kind,
    }));

    assert.strictEqual(hasTheme({ ...full, apps }), shared);
  });

  it.effect('takes an Infisical project slug or UUID, and nothing else', () =>
    Effect.gen(function* () {
      const withProject = (infisicalProject: string) =>
        roundTrip({
          ...full,
          infra: {
            kind: 'alchemy',
            deploy: 'aws',
            state: 'aws',
            infisicalProject,
          },
        });

      yield* withProject('acme-app');
      yield* withProject('00000000-0000-4000-8000-000000000000');
      const error = yield* Effect.flip(withProject('Acme App'));
      assert.include(error.message, 'infisicalProject');
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('rejects a repository that is not owner/name', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        roundTrip({
          ...full,
          infra: {
            kind: 'alchemy',
            deploy: 'aws',
            state: 'aws',
            ci: { repository: 'acme-app' },
          },
        }),
      );

      assert.include(error.message, 'repository');
    }).pipe(Effect.provide(BunServices.layer)),
  );

  describe('infra.ci.forge', () => {
    const withCi = (ci: InfraCi): ShoemakerConfig => ({
      ...full,
      infra: { kind: 'alchemy', deploy: 'aws', state: 'aws', ci },
    });

    it.effect.each([
      { forge: 'gitea', repository: 'acme_tools/my.repo' },
      { forge: 'github', repository: 'acme/app', previews: false },
      { repository: 'acme/app' },
    ] as const)('round-trips %j', (ci) =>
      Effect.gen(function* () {
        const config = withCi(ci);
        const loaded = yield* roundTrip(config);
        assert.deepStrictEqual(loaded, config);
      }).pipe(Effect.provide(BunServices.layer)),
    );

    it.effect.each([
      { forge: 'gitea', repository: 'acme' },
      { forge: 'github', repository: 'acme_tools/app' },
      { repository: 'acme_tools/app' },
    ] as const)('rejects %j, naming the repository', (ci) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(roundTrip(withCi(ci)));
        assert.include(error.message, 'repository');
      }).pipe(Effect.provide(BunServices.layer)),
    );
  });

  it.effect('renders exactly what oxfmt would', () =>
    Effect.gen(function* () {
      for (const config of [full, defaultConfig('x')]) {
        const text = yield* renderConfigFile(config);
        const formattedConfig = yield* formatContent(CONFIG_PATH, text);
        assert.strictEqual(formattedConfig, text);
      }
    }),
  );

  it.effect('is deterministic and imports defineConfig', () =>
    Effect.gen(function* () {
      const text = yield* renderConfigFile(full);
      const again = yield* renderConfigFile({ ...full });
      assert.strictEqual(text, again);
      assert.isTrue(
        String.startsWith(
          "import { defineConfig } from 'shoemaker/config';\n\nexport default defineConfig({\n",
        )(text),
      );
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('rejects an invalid config', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const valid = yield* renderConfigFile(full);

      yield* fs.writeFileString(
        path.join(dir, CONFIG_PATH),
        String.replace(`name: '${full.name}'`, "name: 'Not Kebab'")(valid),
      );

      const error = yield* Effect.flip(loadConfig(dir));
      assert.strictEqual(error._tag, 'shoemaker/config/load/ConfigError');
      assert.include(error.message, '["name"]');
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      'a missing API',
      [{ name: 'web', kind: 'tanstack-start', api: 'nope' }],
      'nope is not an effect-api app',
    ],
    [
      'a host that is not a site',
      [
        { name: 'cli', kind: 'effect-cli', api: 'api' },
        { name: 'api', kind: 'effect-api' },
      ],
      'only a tanstack-start app can serve an API',
    ],
    [
      'an API served twice',
      [
        { name: 'web', kind: 'tanstack-start', api: 'api' },
        { name: 'docs', kind: 'tanstack-start', api: 'api' },
        { name: 'api', kind: 'effect-api' },
      ],
      'api is already served by another app',
    ],
    [
      "a name taken by an API's contract",
      [
        { name: 'api', kind: 'effect-api' },
        { name: 'api-contract', kind: 'effect-cli' },
      ],
      'api-contract is reserved for its HttpApi contract package',
    ],
    [
      'an Android release from a non-Expo app',
      [
        {
          name: 'cli',
          kind: 'effect-cli',
          androidRelease: { package: 'com.example.cli' },
        },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an expo or effect-ui-native app ships Android releases',
    ],
    [
      'an Android release from an Effect UI web app',
      [
        {
          name: 'site',
          kind: 'effect-ui',
          androidRelease: { package: 'com.example.site' },
        },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an expo or effect-ui-native app ships Android releases',
    ],
    [
      'an Android application id that is not one',
      [
        {
          name: 'mobile',
          kind: 'expo',
          androidRelease: { package: 'mobile' },
        },
        { name: 'api', kind: 'effect-api' },
      ],
      '["androidRelease"]["package"]',
    ],
    [
      'an app named after the shared theme package',
      [
        { name: 'web', kind: 'tanstack-start' },
        { name: 'mobile', kind: 'expo' },
        { name: 'theme', kind: 'effect-cli' },
        { name: 'api', kind: 'effect-api' },
      ],
      'theme is reserved for the design tokens',
    ],
    [
      'a rendering on an app that is not effect-ui',
      [
        { name: 'web', kind: 'tanstack-start', rendering: 'spa' },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an effect-ui app chooses how it renders',
    ],
    [
      'a rendering on an effect-api app',
      [{ name: 'api', kind: 'effect-api', rendering: 'ssr' }],
      'only an effect-ui app chooses how it renders',
    ],
    [
      'a rendering on an Effect UI native app',
      [
        { name: 'mobile', kind: 'effect-ui-native', rendering: 'spa' },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an effect-ui app chooses how it renders',
    ],
    [
      'a domain on an Effect UI native app',
      [
        { name: 'mobile', kind: 'effect-ui-native', domain: 'example.com' },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an effect-ui app takes a domain',
    ],
    [
      'a domain that is not a bare hostname',
      [
        { name: 'site', kind: 'effect-ui', domain: 'https://example.com' },
        { name: 'api', kind: 'effect-api' },
      ],
      '["domain"]',
    ],
    [
      'a runtime on an app that is not effect-api',
      [
        { name: 'cli', kind: 'effect-cli', runtime: 'bun' },
        { name: 'api', kind: 'effect-api' },
      ],
      'only an effect-api app chooses a runtime',
    ],
    [
      'a Worker-only API in a repo that does not deploy to Cloudflare',
      [{ name: 'api', kind: 'effect-api', runtime: 'worker' }],
      "'worker' needs infra.deploy 'cloudflare'",
    ],
  ] as const)('rejects %s', ([, apps, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(roundTrip({ ...full, apps }));
      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      'without changesets',
      { features: { ...full.features, changesets: false } },
      'needs features.changesets',
    ],
    ['without GitHub Actions', { ci: 'none' }, "needs ci: 'github'"],
  ] as const)('rejects an Android release %s', ([, overrides, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(roundTrip({ ...full, ...overrides }));
      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      'a frontend package without an API',
      [{ name: 'frontend', kind: 'frontend' }],
      'a frontend package names the effect-api app it calls',
    ],
    [
      'a library with an API',
      [{ name: 'domain', kind: 'library', api: 'api' }],
      'only a frontend package calls an API',
    ],
    [
      'a frontend package for a missing API',
      [{ name: 'frontend', kind: 'frontend', api: 'web' }],
      'web is not an effect-api app',
    ],
    [
      'two frontend packages for one API',
      [
        { name: 'frontend', kind: 'frontend', api: 'api' },
        { name: 'client', kind: 'frontend', api: 'api' },
      ],
      'api already has a frontend package',
    ],
  ] as const)('rejects %s', ([, packages, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(roundTrip({ ...full, packages }));
      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  // A repo adopted from elsewhere: Bun's test runner, checks and ignores of
  // its own, a preview pin, and Alchemy run through its own commands.
  const adopted: ShoemakerConfig = {
    ...defaultConfig('adopted'),
    packages: [{ name: 'core', kind: 'library' }],
    testRunner: 'bun',
    infra: {
      kind: 'alchemy',
      deploy: 'none',
      state: 'local',
      scripts: false,
      agentsMayRun: true,
    },
    ignore: ['docs/**', 'nix/**'],
    checks: [
      {
        check: 'nix:deadnix:check',
        fix: 'nix:deadnix:fix',
        inputs: ['**/*.nix'],
      },
      { check: 'node:check' },
    ],
    versions: {
      effect: '4.2.1',
      'shoemaker-alchemy':
        'https://shoemaker-pkg.example.com/shoemaker-alchemy/0123456789abcdef',
    },
    skills: { 'catch-up': false, board: true },
  };

  it.effect('round-trips the options an adopted repo sets', () =>
    Effect.gen(function* () {
      const loaded = yield* roundTrip(adopted);
      assert.deepStrictEqual(loaded, adopted);
      const text = yield* renderConfigFile(adopted);
      const formatted = yield* formatContent(CONFIG_PATH, text);
      assert.strictEqual(formatted, text);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      "testRunner 'bun' with an app",
      { apps: [{ name: 'cli', kind: 'effect-cli' }] },
      "testRunner: 'bun' supports library packages only; cli is an app",
    ],
    [
      'a version for a package shoemaker never pins',
      { versions: { 'left-pad': '1.0.0' } },
      'versions.left-pad: shoemaker pins no such package',
    ],
    [
      'a version of latest',
      { versions: { effect: 'latest' } },
      "versions.effect: pin an exact version, range or URL, not 'latest'",
    ],
    [
      'a skill sync does not write',
      { skills: { swarm: true } },
      'skills: swarm is not a skill sync writes',
    ],
    [
      'a check named twice',
      {
        checks: [
          { check: 'node:check' },
          { check: 'nix:check', fix: 'node:check' },
        ],
      },
      'checks: node:check is named twice',
    ],
  ] as const)('rejects %s', ([, overrides, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(roundTrip({ ...adopted, ...overrides }));
      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  const cloudflare = {
    infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
  } as const;

  it.effect.each([
    ['a local wiki', { wiki: { hosting: 'local' } }],
    ['a hosted wiki', { ...cloudflare, wiki: { hosting: 'cloudflare' } }],
    [
      'a public hosted wiki with a domain',
      {
        ...cloudflare,
        wiki: {
          hosting: 'cloudflare',
          visibility: 'public',
          domain: 'wiki.example.com',
        },
      },
    ],
    [
      'a private hosted wiki',
      { ...cloudflare, wiki: { hosting: 'cloudflare', visibility: 'private' } },
    ],
  ] as const)('accepts and renders %s', ([, overrides]) =>
    Effect.gen(function* () {
      const config = { ...adopted, ...overrides };
      const loaded = yield* roundTrip(config);

      assert.deepStrictEqual(loaded.wiki, config.wiki);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect.each([
    [
      'a hosted wiki in a repo that deploys nothing',
      { wiki: { hosting: 'cloudflare' } },
      "wiki.hosting: 'cloudflare' deploys with the repo's stack",
    ],
    [
      'a hosted wiki in a repo that deploys to AWS',
      {
        infra: { kind: 'alchemy', deploy: 'aws', state: 'aws' },
        wiki: { hosting: 'cloudflare' },
      },
      "wiki.hosting: 'cloudflare' deploys with the repo's stack",
    ],
    [
      'visibility on a local wiki',
      { wiki: { hosting: 'local', visibility: 'public' } },
      'wiki.visibility: ',
    ],
    [
      'a domain on a local wiki',
      { wiki: { hosting: 'local', domain: 'wiki.example.com' } },
      'wiki.domain: ',
    ],
    [
      'a wiki domain that is not a bare hostname',
      {
        ...cloudflare,
        wiki: { hosting: 'cloudflare', domain: 'https://wiki.example.com' },
      },
      '["domain"]',
    ],
  ] as const)('rejects %s', ([, overrides, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(roundTrip({ ...adopted, ...overrides }));
      assert.include(error.message, message);
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it('offers a CI deploy only where the config allows one', () => {
    const postgres = {
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'postgres',
    } as const;

    assert.isUndefined(ciDeployProblem(postgres, 'infisical'));
    assert.include(
      ciDeployProblem(postgres, 'none') ?? '',
      'STATE_DATABASE_URL',
    );
    assert.isDefined(ciDeployProblem({ ...postgres, state: 'local' }, 'none'));
    assert.isDefined(ciDeployProblem({ ...postgres, deploy: 'none' }, 'none'));
    assert.isDefined(ciDeployProblem({ kind: 'none' }, 'none'));
  });
});
