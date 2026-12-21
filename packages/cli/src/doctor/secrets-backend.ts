import { Array, Effect, pipe, Record, String } from 'effect';

import { allDeps } from '../checks/workspace.ts';
import type { Repo } from '../engine/repo.ts';
import { fail, globAll, listSome, manifestsOf, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

// Values live only in the backend (Infisical) or as Effect `Config` defaults
// in code. Retired varlock / secretspec artifacts, dotenv files (which Bun,
// Vite and Expo auto-load), and `Secrets.DotEnv` in Alchemy stacks bypass the
// stack's `secrets` list.

const RETIRED_MIGRATION =
  'follow the shoemaker changelog migration steps to remove varlock/secretspec and switch to Alchemy-only secrets';

const RETIRED_FILES = [
  '.env.schema',
  '**/.env.schema',
  'secretspec.toml',
  '**/secretspec.toml',
];

// The Infisical CLI's config: it holds the instance address, which comes
// from INFISICAL_DOMAIN and the alchemy profile instead.
const INFISICAL_CLI_CONFIG = ['.infisical.json', '**/.infisical.json'];

// A line that runs or installs a retired tool, outside comments: shell and
// Nix both start one with `#` at a line's start or after whitespace.
const RETIRED_TOOL = /(?:^|[^\w-])(varlock|secretspec)\b/u;
const COMMENT = /(?:^|\s)#.*$/u;

const retiredToolLines = (text: string) =>
  pipe(
    String.split(text, '\n'),
    Array.map(String.replace(COMMENT, '')),
    Array.filter((line) => RETIRED_TOOL.test(line)),
  );

const DOTENV_NAMES = Array.flatMap(
  ['', '.development', '.staging', '.production', '.test'],
  (stage) => [`.env${stage}`, `.env${stage}.local`],
);

const ASSIGNMENT = /^(?:export\s+)?([A-Za-z_]\w*)\s*=(.*)$/u;
const STACK_DOTENV = /\bSecrets\.DotEnv\b/u;
const DIRECT_DOTENV = /\bDotEnv\s*\(/u;
const SECRETS_IMPORT = /from\s+['"]alchemy\/Secrets['"]/u;

const isVarlockDep = (name: string) =>
  name === 'varlock' || String.startsWith('@varlock/')(name);

const isInfisicalConfig = (configText: string | undefined) =>
  configText !== undefined &&
  /\bsecrets\s*:\s*['"]infisical['"]/u.test(configText);

const assignedKeys = (text: string) =>
  pipe(
    String.split(text, '\n'),
    Array.map(String.trim),
    Array.flatMap((line) => {
      if (line === '' || String.startsWith('#')(line)) return [];
      const match = ASSIGNMENT.exec(line);
      const key = match?.[1];
      const value = String.trim(match?.[2] ?? '');

      if (key === undefined || /^(?:#.*|""|'')?$/u.test(value)) return [];

      return [key];
    }),
    Array.dedupe,
  );

const retiredFindings = Effect.fnUntraced(function* (repo: Repo) {
  const findings: Array<Finding> = [];
  const leftover = yield* globAll(repo, RETIRED_FILES);

  for (const path of leftover) {
    findings.push(
      fail(`${path} belongs to a retired secrets manager`, {
        path,
        fix: `delete ${path} and ${RETIRED_MIGRATION}`,
      }),
    );
  }

  for (const path of yield* globAll(repo, INFISICAL_CLI_CONFIG)) {
    findings.push(
      fail(
        `${path} is the Infisical CLI's config, which this repo doesn't use`,
        {
          path,
          fix: `delete ${path}: the Infisical address comes from INFISICAL_DOMAIN and the alchemy profile, never a file in the repo`,
        },
      ),
    );
  }

  const envrc = yield* repo.read('.envrc');

  if (envrc !== undefined && retiredToolLines(envrc).length > 0) {
    findings.push(
      fail('.envrc runs a retired secrets manager, which now loads nothing', {
        path: '.envrc',
        fix: `remove the line; to load a few values into the shell, use the README's \`alchemy-shell --only\` direnv line, and ${RETIRED_MIGRATION}`,
      }),
    );
  }

  const flake = yield* repo.read('flake.nix');

  if (flake !== undefined && retiredToolLines(flake).length > 0) {
    findings.push(
      fail('flake.nix installs a retired secrets manager', {
        path: 'flake.nix',
        fix: `remove varlock/secretspec from the dev shell's packages and ${RETIRED_MIGRATION}`,
      }),
    );
  }

  const manifests = yield* manifestsOf(repo);

  for (const manifest of manifests) {
    const manifestPath =
      manifest.dir === '' || manifest.dir === '.'
        ? 'package.json'
        : `${manifest.dir}/package.json`;

    const deps = Array.filter(Record.keys(allDeps(manifest.pkg)), isVarlockDep);
    const { workspaces } = manifest.pkg;

    const catalogMap =
      workspaces !== undefined && 'catalog' in workspaces
        ? (workspaces.catalog ?? {})
        : {};

    const catalog = Array.filter(Record.keys(catalogMap), isVarlockDep);
    const found = Array.dedupe([...deps, ...catalog]);

    if (found.length > 0) {
      findings.push(
        fail(
          `${manifestPath} still depends on retired varlock packages: ${listSome(found, 5)}`,
          {
            path: manifestPath,
            fix: `remove them from ${manifestPath} and ${RETIRED_MIGRATION}`,
          },
        ),
      );
    }
  }

  return findings;
});

// `.env` or `.env.<name>`, not other dotfiles that merely start with `.env`:
// direnv's `.envrc` is a shell script, whose exports (INFISICAL_DOMAIN, say)
// can't live in Infisical.
const isCheckedDotenv = (filePath: string) => {
  const base = Array.lastNonEmpty(String.split(filePath, '/'));

  return (
    (base === '.env' || String.startsWith('.env.')(base)) &&
    base !== '.env.example' &&
    base !== '.env.schema'
  );
};

// Dotenv files are read by path in every workspace dir (to catch gitignored
// files) and by glob (to catch any tracked `.env.<custom>` anywhere).
const dotenvFindings = Effect.fnUntraced(function* (
  repo: Repo,
  infisical: boolean,
) {
  const manifests = yield* manifestsOf(repo);
  const dirs = Array.dedupe(['', ...Array.map(manifests, (m) => m.dir)]);
  const candidates = new Set<string>();

  for (const dir of dirs) {
    for (const file of DOTENV_NAMES) {
      candidates.add(dir === '' || dir === '.' ? file : `${dir}/${file}`);
    }
  }

  for (const matched of yield* globAll(repo, ['.env*', '**/.env*'])) {
    if (isCheckedDotenv(matched)) candidates.add(matched);
  }

  const fix = infisical
    ? 'move each value to Infisical (or a Config default in code for non-secrets) and delete the dotenv file'
    : "set `secrets: 'infisical'` in shoemaker.config.ts, store each value in Infisical (or a Config default in code for non-secrets), and delete the dotenv file";

  const findings: Array<Finding> = [];

  yield* Effect.forEach(
    Array.sort([...candidates], String.Order),
    Effect.fnUntraced(function* (path) {
      const text = yield* repo.read(path);

      if (text === undefined) return;
      const keys = assignedKeys(text);

      if (keys.length === 0) return;
      findings.push(
        fail(`${path} assigns env variables: ${listSome(keys, 5)}`, {
          path,
          fix,
        }),
      );
    }),
    { concurrency: 1, discard: true },
  );

  return findings;
});

const stackDotenvFindings = Effect.fnUntraced(function* (repo: Repo) {
  const stacks = yield* globAll(repo, ['alchemy.run.ts', 'infra/**/*.ts']);
  const findings: Array<Finding> = [];

  yield* Effect.forEach(
    stacks,
    Effect.fnUntraced(function* (path) {
      const text = yield* repo.read(path);

      if (text === undefined) return;

      if (
        STACK_DOTENV.test(text) ||
        (SECRETS_IMPORT.test(text) && DIRECT_DOTENV.test(text))
      ) {
        findings.push(
          fail(`${path} loads secrets from a dotenv file (Secrets.DotEnv)`, {
            path,
            fix: 'remove Secrets.DotEnv from the stack and load values from Infisical (infra/infisical.ts) instead',
          }),
        );
      }
    }),
    { concurrency: 1, discard: true },
  );

  return findings;
});

export const secretsBackend: DoctorCheck = {
  id: 'secrets-backend',
  description:
    'No retired secrets manager files, no dotenv assignments, and no Secrets.DotEnv in Alchemy stacks',
  run: Effect.fnUntraced(function* (repo) {
    const configText = yield* repo.read('shoemaker.config.ts');
    const infisical = isInfisicalConfig(configText);

    const findings: Array<Finding> = [
      ...(yield* retiredFindings(repo)),
      ...(yield* dotenvFindings(repo, infisical)),
      ...(yield* stackDotenvFindings(repo)),
    ];

    return findings.length > 0
      ? findings
      : [pass('values live only in the secrets backend')];
  }),
};
