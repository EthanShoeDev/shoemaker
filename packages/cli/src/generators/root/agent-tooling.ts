import { Array as Arr, Record as Rec, String as Str } from 'effect';

import {
  hasAgentToolingSync,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import { GeneratedFile, type Generator } from '../../engine/types.ts';
import { owned, region, seed } from '../shared.ts';
import { mcpServers } from './mcp.ts';

export const RULESYNC_PACKAGE = 'rulesync';

export const MCP_SOURCE = '.rulesync/mcp.jsonc';
const MCP_REGION = 'mcp-servers';

// What Rulesync writes for each harness's project MCP servers: the file and
// the key holding its server map.
export const NATIVE_MCP_MAPS = [
  { path: '.mcp.json', key: 'mcpServers' },
  { path: '.agents/mcp_config.json', key: 'mcpServers' },
  { path: '.codex/config.toml', key: 'mcp_servers' },
] as const;

// Project scope, and the repo's own source and output roots, on every run.
const ROOTS = '--input-roots .rulesync --output-roots .';

export const agentToolingScripts = {
  'agents:sync': `rulesync generate ${ROOTS}`,
  'agents:check': `shoemaker check agent-mcp && rulesync generate --check ${ROOTS}`,
};

// Read by agents:check: a change to any of them can be drift.
const AGENT_TOOLING_INPUTS = [
  'rulesync.jsonc',
  '.rulesync/**',
  ...Arr.map(NATIVE_MCP_MAPS, ({ path }) => path),
  '.agents/skills/**',
  '.claude/skills/**',
  'bun.lock',
];

const schemaUrl = (version: string, file: string) =>
  `https://github.com/dyoshikawa/rulesync/releases/download/v${version}/${file}`;

// Targets by name, never `*`, so a Rulesync release that supports more tools
// writes nothing new. Codex alone writes .agents/skills, which Antigravity
// reads too: two adapters writing one file would fight over its frontmatter.
const rulesyncConfig = (version: string) => `{
  "$schema": "${schemaUrl(version, 'config-schema.json')}",
  "targets": {
    "claudecode": ["mcp", "skills"],
    "antigravity-cli": ["mcp"],
    "codexcli": ["mcp", "skills"]
  },
  "global": false,
  // No sweep of the skill folders: OpenSpec's skills live there too.
  "delete": false,
  // A server only one harness declares is drift, not something to keep.
  "preserveUnownedMcpServers": false
}
`;

const indent = (text: string, prefix: string) =>
  Arr.join(
    Arr.map(Str.split(text, '\n'), (line) =>
      line === '' ? line : `${prefix}${line}`,
    ),
    '\n',
  );

// The region sits first in the map, and every entry in it ends with a comma,
// so the servers written after it stay valid JSONC whether it is empty or
// not. The formatter ignores the file: it would drop the last comma.
// Shoemaker's servers hold only plain string fields (mcp.ts).
const serverEntry = (name: string, server: Readonly<Record<string, string>>) =>
  Arr.join(
    [
      `"${name}": {`,
      Arr.join(
        Arr.map(
          Rec.toEntries(server),
          ([key, value]) => `  "${key}": "${value}"`,
        ),
        ',\n',
      ),
      '},',
    ],
    '\n',
  );

const mcpSource = (config: ShoemakerConfig, version: string) => {
  const servers = Arr.map(Rec.toEntries(mcpServers(config)), ([name, server]) =>
    serverEntry(name, server),
  );
  return `// Project MCP servers for Claude Code, Antigravity CLI and Codex. Edit this
// file, then run \`bun run agents:sync\`: it rewrites .mcp.json,
// .agents/mcp_config.json and .codex/config.toml. Keep a comma after every
// server.
{
  "$schema": "${schemaUrl(version, 'mcp-schema.json')}",
  "mcpServers": {
${indent(region(MCP_REGION, Arr.join(servers, '\n')), '    ')}
  }
}
`;
};

export const agentTooling: Generator = (ctx) =>
  hasAgentToolingSync(ctx.config)
    ? {
        files: [
          owned(
            'rulesync.jsonc',
            rulesyncConfig(ctx.version(RULESYNC_PACKAGE)),
          ),
          GeneratedFile.Text({
            path: MCP_SOURCE,
            strategy: 'managed',
            content: mcpSource(ctx.config, ctx.version(RULESYNC_PACKAGE)),
            verbatim: true,
          }),
          seed('.rulesync/skills/.gitkeep', ''),
        ],
        tasks: [
          {
            name: 'agents:check',
            root: true,
            inputs: AGENT_TOOLING_INPUTS,
            comment:
              'Read-only: each harness declares the shared MCP servers, and the\nfiles Rulesync writes match .rulesync/. `bun run agents:sync` fixes\ndrift; a server added in a harness is imported first (see AGENTS.md).',
          },
        ],
        // Rulesync's layout, not the formatter's: formatting them would be
        // drift for agents:check.
        ignore: [MCP_SOURCE, '.mcp.json', '.codex/config.toml'],
      }
    : {};
