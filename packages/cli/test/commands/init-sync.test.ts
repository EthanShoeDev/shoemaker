import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, Record, String } from 'effect';

import {
  deployChoices,
  remoteRepository,
  wikiChoices,
} from '../../src/commands/init.ts';
import { loadConfig } from '../../src/config/load.ts';
import type { ShoemakerConfig } from '../../src/config/schema.ts';
import { readLock } from '../../src/engine/lock.ts';
import { makeRepo } from '../../src/engine/repo-live.ts';
import { Generate } from '../../src/engine/sync.ts';
import { GeneratedFile } from '../../src/engine/types.ts';
import {
  jsonMerge,
  managed,
  owned,
  region,
  seed,
} from '../../src/generators/shared.ts';
import { run, scratch, withBun } from './helpers.ts';

// Stands in for the real generators so these tests exercise the commands and
// engine, not generator output.
const fakeGenerate = (config: ShoemakerConfig) => ({
  files: [
    jsonMerge('package.json', { name: config.name, private: true }),
    seed('README.md', `# ${config.name}\n`),
    managed(
      'AGENTS.md',
      `# Agents\n\n${region(
        'rules',
        `apps: ${Array.join(
          Array.map(config.apps, (a) => a.name),
          ',',
        )}`,
        '<!--',
      )}\n`,
    ),
    owned('src/index.ts', `export const name = "${config.name}"`),
    GeneratedFile.Text({
      path: 'scripts/hello.sh',
      strategy: 'owned',
      content: '#!/bin/sh\necho hi\n',
      executable: true,
    }),
  ],
  aggregate: {
    tasks: [],
    env: [],
    catalog: [],
    nixPackages: [],
    gitignore: [],
    ignore: [],
  },
});

const provide = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  withBun(effect.pipe(Effect.provideService(Generate, fakeGenerate)));

describe('init + sync', () => {
  it.effect('init --yes scaffolds, then sync is a no-op', () =>
    provide(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* scratch();
        const out: Array<string> = [];

        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            '--apps',
            'effect-api,effect-api:worker',
            dir,
          ],
          out,
        );
        const config = yield* loadConfig(dir);
        assert.strictEqual(config.name, 'my-repo');
        assert.strictEqual(config.scope, 'my-repo');
        assert.strictEqual(config.taskRunner, 'turbo');
        assert.deepStrictEqual(config.apps, [
          { kind: 'effect-api', name: 'api' },
          { kind: 'effect-api', name: 'worker' },
        ]);

        const indexSource = yield* fs.readFileString(
          path.join(dir, 'src/index.ts'),
        );

        assert.strictEqual(indexSource, "export const name = 'my-repo';\n");
        const helloStat = yield* fs.stat(path.join(dir, 'scripts/hello.sh'));
        const mode = helloStat.mode;
        assert.strictEqual((mode % 0o1000).toString(8), '755');
        const repo = yield* makeRepo(dir);
        const lock = yield* readLock(repo);
        assert.deepStrictEqual(
          Array.sort(Record.keys(lock?.files ?? {}), String.Order),
          [
            'AGENTS.md',
            'README.md',
            'package.json',
            'scripts/hello.sh',
            'src/index.ts',
          ],
        );

        const sync: Array<string> = [];
        yield* run(['sync', '--dry-run', '--cwd', dir], sync);
        assert.include(Array.join(sync, '\n'), '4 unchanged, 1 skip');
        assert.notInclude(Array.join(sync, '\n'), 'create');
      }),
    ),
  );

  it.effect('adds alchemy providers and leaves installing to the user', () =>
    provide(
      Effect.gen(function* () {
        const dir = yield* scratch();
        const out: Array<string> = [];
        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            '--infra',
            'alchemy:none',
            '--alchemy-providers',
            'github',
            dir,
          ],
          out,
        );
        const config = yield* loadConfig(dir);
        assert.strictEqual(config.secrets, 'none');
        // Without a prompt, the profile side projects deploy with.
        assert.deepStrictEqual(config.infra, {
          kind: 'alchemy',
          deploy: 'none',
          state: 'local',
          providers: ['github'],
          profile: 'personal',
        });
        assert.include(Array.join(out, '\n'), '  bun install');

        // A repo that deploys nothing may load Infisical over local state.
        const secretsOnly = yield* scratch();
        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            '--infra',
            'alchemy:none:local',
            '--secrets',
            'infisical',
            '--infisical-project',
            'secrets-only',
            '--alchemy-profile',
            'side',
            secretsOnly,
          ],
          [],
        );
        const secretsOnlyConfig = yield* loadConfig(secretsOnly);
        assert.strictEqual(secretsOnlyConfig.secrets, 'infisical');
        assert.include(secretsOnlyConfig.infra, {
          deploy: 'none',
          state: 'local',
          profile: 'side',
        });

        const error = yield* Effect.flip(
          run(
            [
              'init',
              '--yes',
              '--alchemy-providers',
              'github',
              yield* scratch(),
            ],
            [],
          ),
        );

        assert.strictEqual(
          error._tag,
          'shoemaker/commands/shared/CommandFailed',
        );
      }),
    ),
  );

  it.effect('deploys from GitHub Actions only when asked', () =>
    provide(
      Effect.gen(function* () {
        const infra = ['--infra', 'alchemy:cloudflare:cloudflare'];
        const dir = yield* scratch();
        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            ...infra,
            '--ci-deploy',
            'EthanShoeDev/sample',
            '--no-previews',
            dir,
          ],
          [],
        );
        const config = yield* loadConfig(dir);
        assert.strictEqual(config.secrets, 'infisical');
        assert.deepStrictEqual(
          config.infra.kind === 'alchemy' ? config.infra.ci : undefined,
          { repository: 'EthanShoeDev/sample', previews: false },
        );

        const onGitea = yield* scratch();
        const forge = ['--ci-forge', 'gitea'];
        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            ...infra,
            '--ci-deploy',
            'acme/sample',
            ...forge,
            onGitea,
          ],
          [],
        );
        const giteaConfig = yield* loadConfig(onGitea);
        assert.deepStrictEqual(
          giteaConfig.infra.kind === 'alchemy'
            ? giteaConfig.infra.ci
            : undefined,
          { forge: 'gitea', repository: 'acme/sample' },
        );

        const noRepository = yield* Effect.flip(
          run(
            ['init', '--yes', '--no-git', ...infra, ...forge, yield* scratch()],
            [],
          ),
        );

        assert.strictEqual(
          noRepository._tag,
          'shoemaker/commands/shared/CommandFailed',
        );

        // --yes never asks, so no flag means no CI deploy.
        const plain = yield* scratch();
        yield* run(['init', '--yes', '--no-git', ...infra, plain], []);
        const plainConfig = yield* loadConfig(plain);
        assert.isUndefined(
          plainConfig.infra.kind === 'alchemy' ? plainConfig.infra.ci : 'none',
        );

        const local = yield* Effect.flip(
          run(
            [
              'init',
              '--yes',
              '--no-git',
              '--infra',
              'alchemy:cloudflare:local',
              '--ci-deploy',
              'EthanShoeDev/sample',
              yield* scratch(),
            ],
            [],
          ),
        );

        assert.strictEqual(
          local._tag,
          'shoemaker/commands/shared/CommandFailed',
        );
      }),
    ),
  );

  it.effect(
    'serves the API from the site, with a frontend package, unless told not to',
    () =>
      provide(
        Effect.gen(function* () {
          const apps = ['--apps', 'tanstack-start,effect-api'];
          const served = yield* scratch();
          yield* run(['init', '--yes', '--no-git', ...apps, served], []);
          assert.deepStrictEqual((yield* loadConfig(served)).apps, [
            { kind: 'tanstack-start', name: 'web', api: 'api' },
            { kind: 'effect-api', name: 'api' },
          ]);
          assert.deepStrictEqual((yield* loadConfig(served)).packages, [
            { kind: 'frontend', name: 'frontend', api: 'api' },
          ]);

          const plain = yield* scratch();
          yield* run(
            ['init', '--yes', '--no-git', '--no-frontend', ...apps, plain],
            [],
          );
          assert.deepStrictEqual((yield* loadConfig(plain)).packages, []);

          const apart = yield* scratch();
          yield* run(
            ['init', '--yes', '--no-git', '--no-serve-api', ...apps, apart],
            [],
          );
          assert.deepStrictEqual((yield* loadConfig(apart)).apps, [
            { kind: 'tanstack-start', name: 'web' },
            { kind: 'effect-api', name: 'api' },
          ]);
          assert.deepStrictEqual((yield* loadConfig(apart)).packages, []);
        }),
      ),
  );

  it.effect('refuses a non-empty directory without --force', () =>
    provide(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* scratch();
        yield* fs.makeDirectory(dir, { recursive: true });
        yield* fs.writeFileString(path.join(dir, 'existing.txt'), 'x');

        const error = yield* Effect.flip(
          run(['init', '--yes', '--no-git', dir], []),
        );

        assert.strictEqual(
          error._tag,
          'shoemaker/commands/shared/CommandFailed',
        );
      }),
    ),
  );

  it.effect(
    'sync reports a hand-edited owned file as a conflict and exits non-zero',
    () =>
      provide(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const dir = yield* scratch();
          yield* run(['init', '--yes', '--no-git', dir], []);
          const target = path.join(dir, 'src/index.ts');
          yield* fs.writeFileString(
            target,
            "export const name = 'hand edited';\n",
          );

          const out: Array<string> = [];

          const error = yield* Effect.flip(
            run(['sync', '--allow-dirty', '--cwd', dir], out),
          );

          assert.strictEqual(
            error._tag,
            'shoemaker/commands/shared/CommandFailed',
          );
          assert.match(Array.join(out, '\n'), /conflict\s+src\/index\.ts/u);
          // The conflict is left alone.
          const conflictSource = yield* fs.readFileString(target);
          assert.strictEqual(
            conflictSource,
            "export const name = 'hand edited';\n",
          );

          yield* run(
            ['sync', '--allow-dirty', '--force', 'src/**', '--cwd', dir],
            [],
          );
          const forcedSource = yield* fs.readFileString(target);
          assert.strictEqual(forcedSource, "export const name = 'my-repo';\n");
        }),
      ),
  );

  it.effect('add app updates the config and syncs managed regions', () =>
    provide(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* scratch();
        yield* run(['init', '--yes', '--no-git', dir], []);
        const agents = path.join(dir, 'AGENTS.md');
        const original = yield* fs.readFileString(agents);
        yield* fs.writeFileString(agents, `${original}\n## My notes\n`);

        yield* run(
          ['add', 'app', 'effect-cli', '--allow-dirty', '--cwd', dir],
          [],
        );
        const config = yield* loadConfig(dir);
        assert.deepStrictEqual(config.apps, [
          { kind: 'effect-cli', name: 'cli' },
        ]);
        const updated = yield* fs.readFileString(agents);
        assert.include(updated, 'apps: cli');
        assert.include(updated, '## My notes');
      }),
    ),
  );

  it.effect(
    'sync on a retired varlock config writes nothing and prints migration steps',
    () =>
      provide(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const dir = yield* scratch();
          yield* fs.makeDirectory(dir, { recursive: true });
          yield* fs.writeFileString(
            path.join(dir, 'shoemaker.config.ts'),
            "export default { name: 'legacy', secrets: 'varlock' };\n",
          );
          const out: Array<string> = [];

          const error = yield* Effect.flip(
            run(['sync', '--allow-dirty', '--cwd', dir], out),
          );

          assert.strictEqual(
            error._tag,
            'shoemaker/commands/shared/CommandFailed',
          );
          const printed = Array.join(out, '\n');
          assert.include(printed, 'secrets');
          assert.include(printed, "'infisical' | 'none'");
          assert.include(printed, 'migration steps');
          const entries = yield* fs.readDirectory(dir);
          assert.deepStrictEqual(entries, ['shoemaker.config.ts']);
        }),
      ),
  );
});

describe('the CI deploy question', () => {
  const first = (remote: string, ci: 'github' | 'none') =>
    deployChoices(remote, ci)[0]?.value;

  it("offers the remote's host first, else follows the CI answer", () => {
    assert.strictEqual(
      first('git@github.com:acme/app.git\n', 'none'),
      'github',
    );
    assert.strictEqual(
      first('https://git.example.com/acme/app', 'github'),
      'gitea',
    );
    assert.strictEqual(first('', 'github'), 'github');
    assert.strictEqual(first('', 'none'), 'none');
  });

  it('reads owner/name from any remote form', () => {
    for (const remote of [
      'git@github.com:acme/app.git\n',
      'https://github.com/acme/app/',
      'ssh://git@git.example.com:2222/acme/app.git',
      'https://user:token@git.example.com:3000/gitea/acme/app.git',
    ])
      assert.strictEqual(remoteRepository(remote), 'acme/app', remote);
    assert.strictEqual(remoteRepository(''), '');
  });
});

describe('the wiki question', () => {
  const titles = (infra: ShoemakerConfig['infra']) =>
    Array.map(wikiChoices(infra), (choice) => choice.title);

  it('offers Cloudflare hosting only where the stack deploys there', () => {
    assert.deepStrictEqual(titles({ kind: 'none' }), ['none', 'local']);
    assert.deepStrictEqual(
      titles({ kind: 'alchemy', deploy: 'aws', state: 'aws' }),
      ['none', 'local'],
    );
    assert.deepStrictEqual(
      titles({ kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' }),
      ['none', 'local', 'Cloudflare, private', 'Cloudflare, public'],
    );
  });

  it.effect.each([
    [[], undefined],
    [['--wiki', 'none'], undefined],
    [['--wiki', 'local'], { hosting: 'local' }],
    [['--wiki', 'cloudflare'], { hosting: 'cloudflare' }],
    [
      ['--wiki', 'cloudflare:public'],
      { hosting: 'cloudflare', visibility: 'public' },
    ],
  ] as const)('init %j writes wiki %j', ([flags, wiki]) =>
    provide(
      Effect.gen(function* () {
        const dir = yield* scratch();

        yield* run(
          [
            'init',
            '--yes',
            '--no-git',
            '--infra',
            'alchemy:cloudflare:cloudflare',
            ...flags,
            dir,
          ],
          [],
        );

        const config = yield* loadConfig(dir);

        assert.deepStrictEqual(config.wiki, wiki);
      }),
    ),
  );

  it.effect('refuses a hosted wiki in a repo that deploys nothing', () =>
    provide(
      Effect.gen(function* () {
        const dir = yield* scratch();

        const error = yield* Effect.flip(
          run(['init', '--yes', '--no-git', '--wiki', 'cloudflare', dir], []),
        );

        assert.strictEqual(
          error._tag,
          'shoemaker/commands/shared/CommandFailed',
        );
        assert.include(error.message, "wiki.hosting: 'cloudflare'");
      }),
    ),
  );
});
