import {
  Array as Arr,
  Effect,
  Predicate,
  Record as Rec,
  Result,
  String as Str,
} from 'effect';
import { Toml } from 'effect/encoding';

import { isGitignored } from '../checks/sources.ts';
import { parseJsonc } from '../engine/json.ts';
import { fail, globAll, listSome, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

const MCP_FILES = [
  '**/.mcp.json',
  '.cursor/mcp.json',
  '.vscode/mcp.json',
  'opencode.json',
  'opencode.jsonc',
  // Rulesync's source, harness blocks included, and Antigravity's config.
  '.rulesync/mcp.json',
  '.rulesync/mcp.jsonc',
  '.agents/mcp_config.json',
];

// Codex keeps its MCP servers in one table of a file holding much else.
const CODEX_CONFIG = '.codex/config.toml';
const CODEX_SERVERS = 'mcp_servers';

// Values under these keys name environment variables (Codex's
// `bearer_token_env_var`, `env_vars`, Rulesync's `envVars`): declarations, not
// secrets.
const ENV_NAMES = /env_?vars?$/iu;

// Interpolations (`${VAR}`, `${env:VAR}`, `$VAR`, `{env:VAR}`) are references,
// not secrets.
const REFERENCE = /^\$\{?[\w:.-]+\}?$|\$\{[^}]+\}|\{env:[^}]+\}/u;
// A path to a credentials file is not the credential.
const FILE_PATH = /^(?:~|\.{1,2})?\/|\.(?:json|pem|key|p12)$/u;
const TOKEN_SHAPES = [
  /\bsk-[A-Za-z0-9_-]{20,}/u,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/u,
  /\bgithub_pat_\w{20,}/u,
  /\bxox[abprs]-[\w-]{10,}/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bglpat-[\w-]{20,}/u,
  /\bsntrys_[\w-]{20,}/u,
];
const SECRET_KEY =
  /token|secret|api[-_]?key|password|passwd|auth|credential|bearer/iu;
const SECRET_FLAG = /^--?[\w-]*(?:token|secret|key|password)[\w-]*=(.+)$/iu;

// Returns why a string looks like a literal secret, never the value itself.
export const secretKind = (key: string, value: string) => {
  const bearer = /^(?:Bearer|Basic|Token)\s+(\S+)/iu.exec(value);
  if (bearer?.[1] !== undefined) {
    return REFERENCE.test(bearer[1]) ? undefined : 'a literal bearer token';
  }
  if (Arr.some(TOKEN_SHAPES, (shape) => shape.test(value))) return 'an API key';
  const flag = SECRET_FLAG.exec(value);
  if (
    flag?.[1] !== undefined &&
    !REFERENCE.test(flag[1]) &&
    flag[1].length >= 8
  ) {
    return 'a secret in a CLI argument';
  }
  if (
    SECRET_KEY.test(key) &&
    value.length >= 12 &&
    !REFERENCE.test(value) &&
    !FILE_PATH.test(value) &&
    !/^https?:\/\//u.test(value) &&
    !/\s/u.test(value)
  ) {
    return 'a literal credential';
  }
  return undefined;
};

const findSecrets = (
  value: unknown,
  path: ReadonlyArray<string>,
): Array<string> => {
  if (ENV_NAMES.test(path.at(-1) ?? '')) return [];
  if (Predicate.isString(value)) {
    const kind = secretKind(path.at(-1) ?? '', value);
    return kind === undefined
      ? []
      : [`${Arr.join(path, '.')} contains ${kind}`];
  }
  if (Arr.isArray(value))
    return Arr.flatMap(value, (item, index) =>
      findSecrets(item, [...path, String(index)]),
    );
  if (Predicate.isObject(value)) {
    return Arr.flatMap(Rec.toEntries(value), ([key, item]) =>
      findSecrets(item, [...path, key]),
    );
  }
  return [];
};

export const mcpSecrets: DoctorCheck = {
  id: 'mcp-secrets',
  description: 'MCP configs contain no literal bearer tokens or API keys',
  run: Effect.fnUntraced(function* (repo) {
    const gitignore = yield* repo.read('.gitignore');
    const findings: Array<Finding> = [];
    const paths = yield* globAll(repo, MCP_FILES);
    const json = yield* Effect.forEach(
      paths,
      (path) =>
        Effect.map(repo.read(path), (text) => ({
          path,
          value: parseJsonc(text ?? ''),
        })),
      { concurrency: 16 },
    );
    const codex = yield* repo.read(CODEX_CONFIG);
    const documents = [
      ...json,
      ...(codex === undefined
        ? []
        : [
            {
              path: CODEX_CONFIG,
              // The MCP table alone: the rest of the file is not about servers.
              value: Result.match(Toml.parse(codex), {
                onFailure: () => undefined,
                onSuccess: (doc) => ({ [CODEX_SERVERS]: doc[CODEX_SERVERS] }),
              }),
            },
          ]),
    ];
    for (const { path, value } of documents) {
      const hits = findSecrets(value, []);
      if (hits.length === 0) continue;
      const name = Arr.lastNonEmpty(Str.split(path, '/'));
      findings.push(
        isGitignored(gitignore, path) || isGitignored(gitignore, name)
          ? pass(
              `${path} has literal secrets but is gitignored (${listSome(hits, 3)})`,
              path,
            )
          : fail(`SECURITY: ${path} is committed with ${listSome(hits, 3)}`, {
              path,
              fix: 'rotate the credential now (it is in git history), then reference an environment variable loaded from Infisical via alchemy-shell',
            }),
      );
    }
    return findings.length > 0
      ? findings
      : [pass('no literal secrets in MCP configs')];
  }),
};

export const securityChecks = [mcpSecrets];
