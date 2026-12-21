import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option } from 'effect';

import { secretsBackend } from '../../src/doctor/secrets-backend.ts';
import { failures, jsonFiles, runCheck } from './helpers.ts';

const VALUE = 'do-not-print-me-secret-1234';

describe('secrets-backend doctor check', () => {
  it.effect(
    'passes a clean repo with no retired files, dotenv assignments or Secrets.DotEnv',
    () =>
      Effect.gen(function* () {
        const findings = yield* runCheck(secretsBackend, {
          'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
          'alchemy.run.ts':
            "import { stageSecrets } from './infra/infisical.ts';\nexport default Alchemy.Stack('app', { secrets: stageSecrets }, program);\n",
          '.env.example':
            'DATABASE_URL=postgres://localhost/example\nPORT=3000\n',
        });

        assert.deepStrictEqual(
          Array.map(findings, (f) => f.ok),
          [true],
        );
      }),
  );

  it.effect(
    'rejects leftover .env.schema, secretspec.toml and varlock packages',
    () =>
      Effect.gen(function* () {
        const manifests = yield* jsonFiles({
          'package.json': {
            name: 'legacy',
            devDependencies: { varlock: '^1.25.0' },
            workspaces: {
              catalog: { '@varlock/vite-integration': '^1.5.6' },
            },
          },
        });

        const found = yield* failures(secretsBackend, {
          ...manifests,
          '.env.schema': 'PORT=3000\n',
          'apps/api/secretspec.toml': '[project]\nname = "api"\n',
        });

        assert.deepStrictEqual(
          Array.map(found, (f) => f.path),
          ['.env.schema', 'apps/api/secretspec.toml', 'package.json'],
        );

        for (const finding of found) {
          assert.include(finding.fix ?? '', 'migration steps');
        }
      }),
  );

  it.effect(
    'fails on any dotenv assignment (secret or plain setting), never printing values, and allows .env.example',
    () =>
      Effect.gen(function* () {
        const manifests = yield* jsonFiles({
          'package.json': { name: 'demo', workspaces: ['apps/*'] },
          'apps/api/package.json': { name: '@demo/api' },
        });

        const found = yield* failures(secretsBackend, {
          ...manifests,
          '.gitignore': '.env.local\n',
          'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
          '.env.local': `STRIPE_SECRET_KEY=${VALUE}\n`,
          'apps/api/.env': 'PORT=3000\n',
          '.env.example': 'STRIPE_SECRET_KEY=placeholder\nPORT=3000\n',
        });

        assert.deepStrictEqual(
          Array.map(found, (f) => [f.path, f.message]),
          [
            [
              '.env.local',
              '.env.local assigns env variables: STRIPE_SECRET_KEY',
            ],
            ['apps/api/.env', 'apps/api/.env assigns env variables: PORT'],
          ],
        );

        const allText = Array.join(
          Array.map(found, (f) => `${f.message} ${f.fix ?? ''}`),
          '\n',
        );

        assert.notInclude(allText, VALUE);
        assert.include(allText, 'Infisical');
        assert.include(allText, 'Config default');
      }),
  );

  it.effect("ignores direnv's .envrc but still checks .env.<name>", () =>
    Effect.gen(function* () {
      const found = yield* failures(secretsBackend, {
        'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
        '.envrc': 'use flake\nexport INFISICAL_DOMAIN=https://example.test\n',
        'apps/api/.envrc': 'export FOO=bar\n',
        'apps/api/.env.custom': 'FOO=bar\n',
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['apps/api/.env.custom'],
      );
    }),
  );

  it.effect(
    'rejects an .envrc or flake.nix that still uses a retired tool, and .infisical.json',
    () =>
      Effect.gen(function* () {
        const found = yield* failures(secretsBackend, {
          'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
          '.envrc':
            '# shoemaker:begin dev-shell\nuse flake\n# shoemaker:end dev-shell\neval "$(varlock load --format shell)"\n',
          'flake.nix': '{\n  packages = [ pkgs.bun pkgs.secretspec ];\n}\n',
          '.infisical.json': '{"workspaceId":"x"}\n',
        });

        assert.sameMembers(
          Array.map(found, (f) => f.path ?? ''),
          ['.envrc', 'flake.nix', '.infisical.json'],
        );

        const fixFor = (path: string) =>
          Option.match(
            Array.findFirst(found, (f) => f.path === path),
            { onNone: () => '', onSome: (f) => f.fix ?? '' },
          );

        assert.include(fixFor('.envrc'), 'alchemy-shell --only');
        assert.include(fixFor('.infisical.json'), 'INFISICAL_DOMAIN');
      }),
  );

  it.effect(
    'passes a plain .envrc, and a comment that names a retired tool',
    () =>
      Effect.gen(function* () {
        const found = yield* failures(secretsBackend, {
          'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
          '.envrc':
            '# shoemaker:begin dev-shell\nuse flake # replaced varlock\n# shoemaker:end dev-shell\n# replaced varlock with alchemy-shell\n',
          'flake.nix':
            '{\n  # secretspec is gone\n  packages = [ pkgs.bun ]; # secretspec removed\n}\n',
        });

        assert.lengthOf(found, 0);
      }),
  );

  it.effect("names secrets: 'infisical' in the fix when secrets is none", () =>
    Effect.gen(function* () {
      const found = yield* failures(secretsBackend, {
        'shoemaker.config.ts': "export default { secrets: 'none' };\n",
        '.env': `API_KEY=${VALUE}\n`,
      });

      assert.lengthOf(found, 1);
      assert.include(found[0]?.fix ?? '', "secrets: 'infisical'");
    }),
  );

  it.effect('fails when an Alchemy stack lists Secrets.DotEnv', () =>
    Effect.gen(function* () {
      const found = yield* failures(secretsBackend, {
        'alchemy.run.ts':
          "export default Alchemy.Stack('app', { secrets: [Alchemy.Secrets.DotEnv()] }, program);\n",
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['alchemy.run.ts'],
      );
      assert.include(found[0]?.message ?? '', 'alchemy.run.ts');
    }),
  );
});
