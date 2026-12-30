import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, Record } from 'effect';

import {
  agentsMd,
  cloudflareObservabilityMcp,
} from '../../src/doctor/agents.ts';
import { mcpSecrets, secretKind } from '../../src/doctor/security.ts';
import { runCapture } from '../../src/engine/process.ts';
import { makeRepo } from '../../src/engine/repo-live.ts';
import { failures, jsonFiles, runCheck } from './helpers.ts';

const TOKEN = 'abcDEF123456ghiJKL789';

describe('security doctor checks', () => {
  it('secretKind recognises literal secrets but not references', () => {
    assert.strictEqual(
      secretKind('Authorization', `Bearer ${TOKEN}`),
      'a literal bearer token',
    );
    assert.isUndefined(
      // oxlint-disable-next-line eslint/no-template-curly-in-string -- a literal env reference is the input under test
      secretKind('Authorization', 'Bearer ${BETTERSTACK_TOKEN}'),
    );
    assert.strictEqual(
      secretKind('arg', `--access-token=${TOKEN}`),
      'a secret in a CLI argument',
    );
    // oxlint-disable-next-line eslint/no-template-curly-in-string -- a literal env reference is the input under test
    assert.isUndefined(secretKind('arg', '--access-token=${SENTRY_TOKEN}'));
    assert.strictEqual(
      secretKind('OPENAI_API_KEY', `sk-${TOKEN}${TOKEN}`),
      'an API key',
    );
    assert.isUndefined(
      secretKind(
        'GOOGLE_APPLICATION_CREDENTIALS',
        '{env:HOME}/.config/gcloud/creds.json',
      ),
    );
    assert.isUndefined(secretKind('url', 'https://mcp.example.com/token'));
  });

  it.effect('mcp-secrets fails on a committed token without printing it', () =>
    Effect.gen(function* () {
      const files = yield* jsonFiles({
        '.mcp.json': {
          mcpServers: {
            betterstack: {
              type: 'http',
              headers: { Authorization: `Bearer ${TOKEN}` },
            },
          },
        },
      });

      const found = yield* failures(mcpSecrets, files);
      assert.lengthOf(found, 1);
      assert.include(found[0]?.message ?? '', 'SECURITY: .mcp.json');
      assert.include(
        found[0]?.message ?? '',
        'mcpServers.betterstack.headers.Authorization',
      );
      assert.notInclude(
        Array.join(
          Array.map(found, (f) => `${f.message} ${f.fix ?? ''}`),
          '\n',
        ),
        TOKEN,
      );
    }),
  );

  it.effect('mcp-secrets goes by what git tracks, not by .gitignore', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();

      const files = {
        ...(yield* jsonFiles({
          '.mcp.json': {
            mcpServers: {
              x: { headers: { Authorization: `Bearer ${TOKEN}` } },
            },
          },
        })),
        '.codex/config.toml': `[mcp_servers.x.http_headers]\nAuthorization = "Bearer ${TOKEN}"\n`,
        '.gitignore': '.mcp.json\n.codex/\n',
      };

      yield* fs.makeDirectory(path.join(dir, '.codex'));
      yield* Effect.forEach(
        Record.toEntries(files),
        ([file, content]) => fs.writeFileString(path.join(dir, file), content),
        { concurrency: 1, discard: true },
      );

      const failedPaths = Effect.gen(function* () {
        const repo = yield* makeRepo(dir);
        const findings = yield* mcpSecrets.run(repo);

        return Array.map(
          Array.filter(findings, (f) => !f.ok),
          (f) => f.path,
        );
      });

      yield* runCapture('git', ['init', '-q'], dir);
      const ignored = yield* failedPaths;
      assert.deepStrictEqual(ignored, []);

      yield* runCapture(
        'git',
        ['add', '-f', '.mcp.json', '.codex/config.toml'],
        dir,
      );
      const tracked = yield* failedPaths;
      assert.deepStrictEqual(tracked, ['.mcp.json', '.codex/config.toml']);
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer)),
  );

  it.effect('mcp-secrets passes a server without a secret', () =>
    Effect.gen(function* () {
      const files = yield* jsonFiles({
        '.mcp.json': {
          mcpServers: { x: { command: 'bunx', args: ['mcp'] } },
        },
      });

      const found = yield* failures(mcpSecrets, files);
      assert.lengthOf(found, 0);
    }),
  );

  it.effect(
    'mcp-secrets reads the Rulesync source, harness blocks and native maps',
    () =>
      Effect.gen(function* () {
        const antigravity = yield* jsonFiles({
          '.agents/mcp_config.json': {
            mcpServers: { docs: { env: { API_KEY: `sk-${TOKEN}${TOKEN}` } } },
          },
        });

        const files = {
          ...antigravity,
          '.rulesync/mcp.jsonc': `// shared servers
{
  "mcpServers": {
    "docs": { "type": "http", "url": "https://docs.example.com/mcp" },
  },
  "codexcli": {
    "mcpServers": {
      "docs": { "headers": { "Authorization": "Bearer ${TOKEN}" } },
    },
  },
}
`,
          '.codex/config.toml': `api_key_note = "${TOKEN}${TOKEN}"

[mcp_servers.docs]
url = "https://docs.example.com/mcp"

[mcp_servers.docs.http_headers]
Authorization = "Bearer ${TOKEN}"
`,
        };

        const found = yield* failures(mcpSecrets, files);

        const messages = Array.join(
          Array.map(found, (f) => f.message),
          '\n',
        );

        assert.lengthOf(found, 3);

        for (const expected of [
          '.rulesync/mcp.jsonc is committed with codexcli.mcpServers.docs.headers.Authorization',
          '.agents/mcp_config.json is committed with mcpServers.docs.env.API_KEY',
          '.codex/config.toml is committed with mcp_servers.docs.http_headers.Authorization',
        ]) {
          assert.include(messages, expected);
        }

        // Codex's other settings are not MCP config.
        assert.notInclude(messages, 'api_key_note');
        assert.notInclude(
          Array.join(
            Array.map(found, (f) => `${f.message} ${f.fix ?? ''}`),
            '\n',
          ),
          TOKEN,
        );
      }),
  );

  it.effect('mcp-secrets accepts variable references and names', () =>
    Effect.gen(function* () {
      const source = yield* jsonFiles({
        '.rulesync/mcp.jsonc': {
          mcpServers: {
            api: {
              command: 'bunx',
              // oxlint-disable-next-line eslint/no-template-curly-in-string -- a literal env reference is the input under test
              env: { API_TOKEN: '${API_TOKEN}' },
              envVars: ['CLOUDFLARE_API_TOKEN'],
            },
          },
        },
      });

      const found = yield* failures(mcpSecrets, {
        ...source,
        '.codex/config.toml': `[mcp_servers.api]
command = "bunx"
env_vars = ["CLOUDFLARE_API_TOKEN"]
bearer_token_env_var = "CLOUDFLARE_API_TOKEN"
`,
      });

      assert.lengthOf(found, 0);
    }),
  );
});

describe('agents doctor check', () => {
  it.effect('AGENTS.md + CLAUDE.md -> @AGENTS.md', () =>
    Effect.gen(function* () {
      const good = yield* runCheck(agentsMd, {
        'AGENTS.md': '# x',
        'CLAUDE.md': '@AGENTS.md\n',
      });

      assert.isTrue(Array.every(good, (f) => f.ok));
      const bad = yield* failures(agentsMd, { 'CLAUDE.md': '# Guidance\n' });
      assert.deepStrictEqual(
        Array.map(bad, (f) => f.message),
        ['no AGENTS.md', 'CLAUDE.md is not `@AGENTS.md`'],
      );
      assert.include(bad[0]?.fix ?? '', 'move CLAUDE.md to AGENTS.md');
    }),
  );

  it.effect(
    'cloudflare-observability-mcp wants the server only where Workers deploy',
    () =>
      Effect.gen(function* () {
        const pkg = (deps: Record<string, string>) => ({
          name: 'x',
          devDependencies: deps,
        });

        const aws = yield* jsonFiles({
          'package.json': pkg({ '@alchemy.run/aws': '2.0.0' }),
        });

        const awsObservabilityFailures = yield* runCheck(
          cloudflareObservabilityMcp,
          aws,
        );

        assert.lengthOf(awsObservabilityFailures, 0);

        const otherServer = yield* jsonFiles({
          'package.json': pkg({ wrangler: '4.0.0' }),
          '.mcp.json': { mcpServers: { other: { type: 'http' } } },
        });

        const missing = yield* failures(
          cloudflareObservabilityMcp,
          otherServer,
        );

        assert.lengthOf(missing, 1);
        assert.strictEqual(missing[0]?.path, '.mcp.json');

        const cloudflare = yield* jsonFiles({
          'package.json': pkg({ '@alchemy.run/cloudflare': '2.0.0' }),
          '.mcp.json': {
            mcpServers: {
              cf: {
                type: 'http',
                url: 'https://observability.mcp.cloudflare.com/mcp',
              },
            },
          },
        });

        const found = yield* runCheck(cloudflareObservabilityMcp, cloudflare);
        assert.isTrue(found.length === 1 && found[0]?.ok === true);
      }),
  );

  it.effect(
    'cloudflare-observability-mcp reads the Rulesync source when there is one',
    () =>
      Effect.gen(function* () {
        const deps = yield* jsonFiles({
          'package.json': {
            name: 'x',
            devDependencies: { '@alchemy.run/cloudflare': '2.0.0' },
          },
        });

        // A .mcp.json with the server does not count: the source decides.
        const stale = yield* jsonFiles({
          '.mcp.json': {
            mcpServers: {
              cf: { url: 'https://observability.mcp.cloudflare.com/mcp' },
            },
          },
        });

        const missing = yield* failures(cloudflareObservabilityMcp, {
          ...deps,
          ...stale,
          '.rulesync/mcp.jsonc': `{
  "mcpServers": {
    // shoemaker:begin mcp-servers
    // shoemaker:end mcp-servers
    "docs": { "type": "http", "url": "https://docs.example.com/mcp" },
  },
}
`,
        });

        assert.lengthOf(missing, 1);
        assert.strictEqual(missing[0]?.path, '.rulesync/mcp.jsonc');
        assert.include(missing[0]?.fix ?? '', 'bun run agents:sync');

        const declared = yield* runCheck(cloudflareObservabilityMcp, {
          ...deps,
          '.rulesync/mcp.jsonc': `{
  "mcpServers": {
    // shoemaker:begin mcp-servers
    "cloudflare-observability": {
      "type": "http",
      "url": "https://observability.mcp.cloudflare.com/mcp"
    },
    // shoemaker:end mcp-servers
  },
}
`,
        });

        assert.isTrue(declared.length === 1 && declared[0]?.ok === true);
      }),
  );
});
