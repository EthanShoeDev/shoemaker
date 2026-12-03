import {
  Array as Arr,
  Effect,
  pipe,
  Record as Rec,
  String as Str,
} from 'effect';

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

const DOTENV_NAMES = Arr.flatMap(
  ['', '.development', '.staging', '.production', '.test'],
  (stage) => [`.env${stage}`, `.env${stage}.local`],
);

const ASSIGNMENT = /^(?:export\s+)?([A-Za-z_]\w*)\s*=(.*)$/u;
const STACK_DOTENV = /\bSecrets\.DotEnv\b/u;
const DIRECT_DOTENV = /\bDotEnv\s*\(/u;
const SECRETS_IMPORT = /from\s+['"]alchemy\/Secrets['"]/u;

const isVarlockDep = (name: string) =>
  name === 'varlock' || Str.startsWith('@varlock/')(name);

const isInfisicalConfig = (configText: string | undefined) =>
  configText !== undefined &&
  /\bsecrets\s*:\s*['"]infisical['"]/u.test(configText);

const assignedKeys = (text: string) =>
  pipe(
    Str.split(text, '\n'),
    Arr.map(Str.trim),
    Arr.flatMap((line) => {
      if (line === '' || Str.startsWith('#')(line)) return [];
      const match = ASSIGNMENT.exec(line);
      const key = match?.[1];
      const value = Str.trim(match?.[2] ?? '');
      if (key === undefined || /^(?:#.*|""|'')?$/u.test(value)) return [];
      return [key];
    }),
    Arr.dedupe,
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
  const manifests = yield* manifestsOf(repo);
  for (const manifest of manifests) {
    const manifestPath =
      manifest.dir === '' || manifest.dir === '.'
        ? 'package.json'
        : `${manifest.dir}/package.json`;
    const deps = Arr.filter(Rec.keys(allDeps(manifest.pkg)), isVarlockDep);
    const { workspaces } = manifest.pkg;
    const catalogMap =
      workspaces !== undefined && 'catalog' in workspaces
        ? (workspaces.catalog ?? {})
        : {};
    const catalog = Arr.filter(Rec.keys(catalogMap), isVarlockDep);
    const found = Arr.dedupe([...deps, ...catalog]);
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
  const base = Arr.lastNonEmpty(Str.split(filePath, '/'));
  return (
    (base === '.env' || Str.startsWith('.env.')(base)) &&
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
  const dirs = Arr.dedupe(['', ...Arr.map(manifests, (m) => m.dir)]);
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
  for (const path of Arr.sort([...candidates], Str.Order)) {
    const text = yield* repo.read(path);
    if (text === undefined) continue;
    const keys = assignedKeys(text);
    if (keys.length === 0) continue;
    findings.push(
      fail(`${path} assigns env variables: ${listSome(keys, 5)}`, {
        path,
        fix,
      }),
    );
  }
  return findings;
});

const stackDotenvFindings = Effect.fnUntraced(function* (repo: Repo) {
  const stacks = yield* globAll(repo, ['alchemy.run.ts', 'stacks/**/*.ts']);
  const findings: Array<Finding> = [];
  for (const path of stacks) {
    const text = yield* repo.read(path);
    if (text === undefined) continue;
    if (
      STACK_DOTENV.test(text) ||
      (SECRETS_IMPORT.test(text) && DIRECT_DOTENV.test(text))
    ) {
      findings.push(
        fail(`${path} loads secrets from a dotenv file (Secrets.DotEnv)`, {
          path,
          fix: 'remove Secrets.DotEnv from the stack and load values from Infisical (stacks/infisical.ts) instead',
        }),
      );
    }
  }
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
