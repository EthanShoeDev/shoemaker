import { assert, describe, it } from '@effect/vitest';
import { Array as Arr, Option, pipe, String as Str } from 'effect';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { allEnvVars } from '../../../src/generators/secrets/env-vars.ts';
import { secretspecToml } from '../../../src/generators/secrets/secretspec.ts';
import { record } from '../files.ts';
import { preset, render } from '../root/fixtures.ts';

const withSecrets = (
  config: ShoemakerConfig,
  secrets: ShoemakerConfig['secrets'],
): ShoemakerConfig => ({ ...config, secrets });

// A `[section]` table's body, up to the next table header.
const tomlTable = (toml: string, table: string) => {
  const start = pipe(
    toml,
    Str.indexOf(`[${table}]\n`),
    Option.getOrElse(() => -1),
  );
  assert.isAtLeast(start, 0, table);
  const rest = Str.slice(start + table.length + 3)(toml);
  return pipe(
    Str.search(rest, /^\[/mu),
    Option.match({
      onNone: () => rest,
      onSome: (next) => Str.slice(0, next)(rest),
    }),
  );
};

describe('varlock', () => {
  const { aggregate, byPath, text, json } = render(
    withSecrets(preset('web'), 'varlock'),
  );
  const schema = text('.env.schema');

  it('says an alchemy deploy reads the same project itself', () => {
    assert.include(schema, 'stacks/infisical.ts');
  });

  it('declares every aggregated var with its decorators', () => {
    assert.include(
      schema,
      '# @defaultSensitive=false @defaultRequired=infer @currentEnv=$APP_ENV',
    );
    for (const v of allEnvVars(aggregate)) {
      assert.match(schema, new RegExp(`^${v.key}=`, 'mu'), v.key);
      const end = pipe(
        schema,
        Str.indexOf(`\n${v.key}=`),
        Option.getOrElse(() => -1),
      );
      const block = Str.slice(0, end)(schema);
      const from = pipe(
        block,
        Str.lastIndexOf('\n# @'),
        Option.getOrElse(() => -1),
      );
      const decorators = Str.slice(from + 3)(block);
      assert.include(decorators, v.required ? '@required' : '@optional');
      if (v.sensitive) assert.include(decorators, '@sensitive');
    }
    assert.isFalse(byPath.has('secretspec.toml'));
  });

  it('leaves a project-owned header slot for plugins above the divider', () => {
    assert.include(
      schema,
      '@currentEnv=$APP_ENV\n# shoemaker:end header\n# Project root decorators (plugins) go here; shoemaker never touches them.\n# ---\n\n# shoemaker:begin vars\n',
    );
  });

  it('shows the Infisical setup without its URL or a live decorator', () => {
    const header = Str.split(schema, '\n# ---\n')[0];
    assert.include(header, 'siteUrl=$INFISICAL_DOMAIN');
    assert.notMatch(header, /^#\s*@(?:plugin|init|setValuesBulk)/mu);
    assert.notMatch(header, /\.env\.local \(gitignored\)/u);
    assert.include(text('AGENTS.md'), 'set up as the comment');
    assert.include(text('AGENTS.md'), '`.env.schema`');
  });

  it('never commits a secret value', () => {
    for (const v of Arr.filter(allEnvVars(aggregate), (x) => x.sensitive)) {
      assert.match(schema, new RegExp(`^${v.key}=$`, 'mu'), v.key);
    }
  });

  it('installs varlock from the catalog at the root', () => {
    const root = json('package.json');
    assert.strictEqual(record(root.devDependencies).varlock, 'catalog:');
    assert.include(aggregate.catalog, 'varlock');
    assert.include(text('.gitignore'), '.env.local');
  });
});

describe('secretspec', () => {
  const { aggregate, byPath, text } = render(
    withSecrets(preset('full'), 'secretspec'),
  );
  const toml = text('secretspec.toml');

  it('says an alchemy deploy reads the same project itself', () => {
    assert.include(toml, 'stacks/infisical.ts');
  });

  it('declares every aggregated var in the default profile', () => {
    assert.include(toml, '[project]\nname = "sample-full"\nrevision = "1.0"');
    const defaults = tomlTable(toml, 'profiles.default');
    for (const v of allEnvVars(aggregate)) {
      assert.match(
        defaults,
        new RegExp(`^${v.key} = \\{ description = `, 'mu'),
      );
    }
    assert.isFalse(byPath.has('.env.schema'));
  });

  it('pins APP_ENV per stage profile', () => {
    for (const stage of ['development', 'staging', 'production']) {
      assert.include(
        tomlTable(toml, `profiles.${stage}`),
        `default = "${stage}"`,
      );
    }
  });

  it('shows a remote provider for every profile, host from the environment', () => {
    assert.include(
      toml,
      '#   infisical = "infisical:///<project uuid>"\n#   [defaults]\n#   providers = ["infisical"]\n',
    );
    assert.include(text('AGENTS.md'), '`secretspec.toml`');
  });

  it('puts the secretspec CLI in the nix shell', () => {
    assert.include(aggregate.nixPackages, 'secretspec');
    assert.match(text('flake.nix'), /^\s+secretspec$/mu);
  });
});

describe('no secrets manager', () => {
  it('has no secrets rule in AGENTS.md', () => {
    const { text } = render(withSecrets(preset('web'), 'none'));
    assert.notInclude(text('AGENTS.md'), '## Secrets');
  });
});

describe('env package', () => {
  // How apps read env (server vs client, secrets vs plain vars) is
  // project-specific, so shoemaker generates no package for it.
  it('is never generated', () => {
    for (const name of ['minimal', 'web', 'full'] as const) {
      const { byPath } = render(preset(name));
      assert.isFalse(byPath.has('packages/env/package.json'), name);
    }
  });
});

describe('secretspec strings', () => {
  it('escapes quotes, backslashes and every control character TOML forbids', () => {
    const toml = secretspecToml('demo', [
      {
        key: 'TOKEN',
        description: 'say "hi" \\ then\ttab\u0001\u007F',
        required: true,
        sensitive: false,
      },
    ]);
    assert.include(
      toml,
      String.raw`TOKEN = { description = "say \"hi\" \\ then\ttab\u0001\u007f", required = true }`,
    );
  });
});
