import { Effect, FileSystem, Path, String } from 'effect';

import { MCP_SOURCE } from '../src/generators/root/agent-tooling.ts';
import { writeText } from './commands/helpers.ts';

// A repo's own agent tooling, for tests that run Rulesync over it: shared
// servers after shoemaker's region, a Codex-only header for one of them, a
// skill with a companion file, and Codex settings that are not MCP.
const PROJECT_SERVERS = `    "bun-tool": {
      "type": "stdio",
      "command": "bun",
      "args": ["run", "scripts/mcp.ts"],
    },
    "docs": { "type": "http", "url": "https://docs.example.com/mcp" },
`;

const CODEX_BLOCK = `  "codexcli": {
    "mcpServers": {
      "docs": {
        "type": "http",
        "url": "https://docs.example.com/mcp",
        "headers": { "X-Client": "codex" },
      },
    },
  },
`;

const SKILL = `---
name: greet
description: Greets the user the way references/guide.md says.
---

Read references/guide.md, then greet.
`;

const CODEX_SETTINGS = 'model = "gpt-5"\n\n[profiles.fast]\nmodel = "o4"\n';

const withFixture = (source: string) =>
  String.replace(
    /\n {2}\}\n\}\n$/u,
    `\n  },\n${CODEX_BLOCK}}\n`,
  )(
    String.replace(
      '// shoemaker:end mcp-servers\n',
      `// shoemaker:end mcp-servers\n${PROJECT_SERVERS}`,
    )(source),
  );

export const SKILL_GUIDE = '# Greeting\n\nSay hello.\n';

// Adds the fixture to a repo shoemaker synced with agent tooling sync on.
export const writeAgentToolingFixture = (dir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const source = yield* fs.readFileString(path.join(dir, MCP_SOURCE));
    yield* writeText(dir, MCP_SOURCE, withFixture(source));
    yield* writeText(dir, '.rulesync/skills/greet/SKILL.md', SKILL);
    yield* writeText(
      dir,
      '.rulesync/skills/greet/references/guide.md',
      SKILL_GUIDE,
    );
    yield* writeText(dir, '.codex/config.toml', CODEX_SETTINGS);
  });
