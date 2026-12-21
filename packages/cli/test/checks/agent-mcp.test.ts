import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { agentMcpCheck } from '../../src/checks/agent-mcp.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { jsonFiles } from '../doctor/helpers.ts';

const check = (files: Readonly<Record<string, string>>) =>
  agentMcpCheck
    .run(makeMemoryRepo(files), { fix: false })
    .pipe(Effect.provide(BunServices.layer));

const SOURCE = `// comment
{
  "$schema": "https://example.com/mcp-schema.json",
  "mcpServers": {
    "local": { "type": "stdio", "command": "bun", "args": ["mcp.ts"] },
    "remote": { "type": "http", "url": "https://example.com/mcp" },
  },
  "codexcli": {
    "mcpServers": {
      "remote": { "type": "http", "url": "https://example.com/mcp", "envVars": ["TOKEN"] },
    },
  },
}
`;

const CODEX = `model = "gpt-5"

[mcp_servers.local]
command = "bun"
args = ["mcp.ts"]

[mcp_servers.remote]
url = "https://example.com/mcp"
env_vars = ["TOKEN"]
`;

// Each harness spells the same two servers its own way.
const native = Effect.map(
  jsonFiles({
    '.mcp.json': {
      mcpServers: {
        local: { type: 'stdio', command: 'bun', args: ['mcp.ts'] },
        remote: { type: 'http', url: 'https://example.com/mcp' },
      },
    },
    '.agents/mcp_config.json': {
      mcpServers: {
        local: { command: 'bun', args: ['mcp.ts'] },
        remote: { serverUrl: 'https://example.com/mcp' },
      },
    },
  }),
  (files) => ({
    ...files,
    '.rulesync/mcp.jsonc': SOURCE,
    '.codex/config.toml': CODEX,
  }),
);

describe('agent-mcp check', () => {
  it.effect('passes when every harness declares the shared IDs', () =>
    Effect.gen(function* () {
      const files = yield* native;
      const result = yield* check(files);
      assert.isTrue(result.ok, result.report);
    }),
  );

  it.effect('passes an empty source with no native maps', () =>
    Effect.gen(function* () {
      assert.isTrue((yield* check({})).ok);

      const empty = yield* check({
        '.rulesync/mcp.jsonc': '{ "mcpServers": {} }',
        '.codex/config.toml': 'model = "gpt-5"\n',
        '.mcp.json': '{}',
      });

      assert.isTrue(empty.ok, empty.report);
    }),
  );

  it.effect('fails a server only one harness declares', () =>
    Effect.gen(function* () {
      const files = yield* native;

      const result = yield* check({
        ...files,
        '.codex/config.toml': `${CODEX}\n[mcp_servers.extra]\ncommand = "x"\n`,
      });

      assert.isFalse(result.ok);
      assert.include(
        result.report,
        '.codex/config.toml: not in .rulesync/mcp.jsonc: extra',
      );
      assert.notInclude(result.report, '.mcp.json:');
    }),
  );

  it.effect('fails a renamed or missing server, naming path and IDs', () =>
    Effect.gen(function* () {
      const files = yield* native;

      const renamed = yield* jsonFiles({
        '.agents/mcp_config.json': {
          mcpServers: {
            local: { command: 'bun' },
            'remote-2': { serverUrl: 'https://example.com/mcp' },
          },
        },
        '.mcp.json': { mcpServers: { local: {} } },
      });

      const result = yield* check({ ...files, ...renamed });
      assert.isFalse(result.ok);
      assert.include(result.report, '.agents/mcp_config.json: missing remote');
      assert.include(
        result.report,
        '.agents/mcp_config.json: not in .rulesync/mcp.jsonc: remote-2',
      );
      assert.include(result.report, '.mcp.json: missing remote');
    }),
  );

  it.effect('fails an override that drops a shared server', () =>
    Effect.gen(function* () {
      // What Rulesync writes for `"codexcli": { "mcpServers": { "remote": null } }`:
      // its own check passes, this one does not.
      const files = yield* native;

      const result = yield* check({
        ...files,
        '.codex/config.toml': '[mcp_servers.local]\ncommand = "bun"\n',
      });

      assert.isFalse(result.ok);
      assert.include(result.report, '.codex/config.toml: missing remote');
    }),
  );

  it.effect('fails malformed files and maps', () =>
    Effect.gen(function* () {
      for (const [files, expected] of [
        [
          { '.rulesync/mcp.jsonc': '{ "mcpServers": ' },
          '.rulesync/mcp.jsonc is not valid JSONC',
        ],
        [
          { '.rulesync/mcp.jsonc': '{ "mcpServers": [] }' },
          '.rulesync/mcp.jsonc: `mcpServers` is not a map',
        ],
        [
          { '.codex/config.toml': 'mcp_servers = 3\n' },
          '.codex/config.toml: `mcp_servers` is not a map',
        ],
        [
          { '.codex/config.toml': '[mcp_servers\n' },
          '.codex/config.toml is not valid TOML',
        ],
        [{ '.mcp.json': '[]' }, '.mcp.json is not an object'],
      ] as const) {
        const result = yield* check(files);
        assert.isFalse(result.ok, expected);
        assert.include(result.report, expected);
      }
    }),
  );
});
