import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Config,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Result,
  Schema,
  Stream,
  String,
} from 'effect';
import { Toml } from 'effect/encoding';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { renderConfigFile } from '../src/config/render.ts';
import { defaultConfig, type ShoemakerConfig } from '../src/config/schema.ts';
import { isJsonRecord, parseJsonc } from '../src/engine/json.ts';
import type { JsonRecord } from '../src/engine/json.ts';
import { MCP_SOURCE } from '../src/generators/root/agent-tooling.ts';
import { CLOUDFLARE_OBSERVABILITY_MCP } from '../src/generators/root/mcp.ts';
import {
  SKILL_GUIDE,
  writeAgentToolingFixture,
} from './agent-tooling-fixture.ts';
import { run, scratch, writeText } from './commands/helpers.ts';
import { jsonFiles } from './doctor/helpers.ts';

// The shipped `agents:*` scripts against the pinned Rulesync, in a repo
// shoemaker generated. Nothing here starts an MCP server or reaches a
// network: Rulesync only reads and writes files.

const config: ShoemakerConfig = {
  ...defaultConfig('sample'),
  infra: {
    kind: 'alchemy',
    deploy: 'none',
    state: 'local',
    providers: ['cloudflare'],
  },
};

const CLI = new URL('..', import.meta.url).pathname;

interface Sandbox {
  readonly dir: string;
  readonly home: string;
  readonly path: string;
}

const exec = (sandbox: Sandbox, args: ReadonlyArray<string>, cwd?: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const [command = 'bun', ...rest] = args;

      const handle = yield* spawner.spawn(
        ChildProcess.make(command, rest, {
          cwd: cwd ?? sandbox.dir,
          env: { PATH: sandbox.path, HOME: sandbox.home, NO_COLOR: '1' },
          extendEnv: true,
        }),
      );

      const [stdout, stderr, code] = yield* Effect.all(
        [
          handle.stdout.pipe(Stream.decodeText, Stream.mkString),
          handle.stderr.pipe(Stream.decodeText, Stream.mkString),
          handle.exitCode,
        ],
        { concurrency: 3 },
      );

      return { code: Number(code), output: `${stdout}${stderr}` };
    }),
  );

const bunRun = (sandbox: Sandbox, ...script: ReadonlyArray<string>) =>
  exec(sandbox, ['bun', 'run', ...script]);

// Every file under `dir`, path -> contents.
const snapshot = (dir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = yield* fs.readDirectory(dir, { recursive: true });

    const files = yield* Effect.filter(entries, (entry) =>
      Effect.map(
        fs.stat(path.join(dir, entry)),
        (info) => info.type === 'File',
      ),
    );

    const contents = yield* Effect.forEach(
      Array.sort(files, String.Order),
      (file) =>
        Effect.map(
          fs.readFileString(path.join(dir, file)),
          (text) => [file, text] as const,
        ),
      { concurrency: 16 },
    );

    return Record.fromEntries(contents);
  });

// Asserts `dir` holds exactly `expected`.
const expectFiles = (
  dir: string,
  expected: Readonly<Record<string, string>>,
  message?: string,
) =>
  Effect.map(snapshot(dir), (files) =>
    assert.deepStrictEqual(files, expected, message),
  );

// Runs a root script and asserts whether it succeeded.
const expectScript = (
  sandbox: Sandbox,
  succeeds: boolean,
  ...script: ReadonlyArray<string>
) =>
  Effect.map(bunRun(sandbox, ...script), (result) => {
    if (succeeds) assert.strictEqual(result.code, 0, result.output);
    else assert.notStrictEqual(result.code, 0, result.output);
  });

// This shell's PATH, after the given folders.
const searchPath = (...first: ReadonlyArray<string>) =>
  Effect.map(Config.String('PATH').pipe(Config.withDefault('')), (inherited) =>
    Array.join([...first, inherited], ':'),
  );

// The table at `key` of a harness file Rulesync wrote.
const servers = (
  value: Schema.Json | undefined,
  key = 'mcpServers',
): JsonRecord => {
  const map = isJsonRecord(value) ? value[key] : undefined;

  return isJsonRecord(map) ? map : {};
};

const jsonServers = (text: string | undefined) =>
  servers(parseJsonc(text ?? ''));

const setup = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* scratch();
  const home = yield* fs.makeTempDirectoryScoped();
  const bin = yield* fs.makeTempDirectoryScoped();
  const configText = yield* renderConfigFile(config);
  yield* writeText(dir, 'shoemaker.config.ts', configText);
  yield* run(['sync', '--allow-dirty', '--cwd', dir], []);
  // `shoemaker check agent-mcp` runs this checkout's CLI.
  yield* writeText(
    bin,
    'shoemaker',
    `#!/bin/sh\nexec bun ${path.join(CLI, 'src/bin.ts')} "$@"\n`,
  );
  yield* fs.chmod(path.join(bin, 'shoemaker'), 0o755);

  const sandbox: Sandbox = {
    dir,
    home,
    path: yield* searchPath(bin, path.join(CLI, 'node_modules/.bin')),
  };

  yield* writeAgentToolingFixture(dir);

  return sandbox;
});

const IS_GENERATED =
  /^(?:\.mcp\.json|\.agents\/mcp_config\.json|\.codex\/config\.toml|\.claude\/skills\/greet\/.+|\.agents\/skills\/greet\/.+)$/u;

describe('the agents:* scripts with the pinned Rulesync', () => {
  it.effect(
    'publish shared servers and skills to the three harnesses, repeatably',
    () =>
      Effect.gen(function* () {
        const sandbox = yield* setup;
        const before = yield* snapshot(sandbox.dir);

        const preview = yield* bunRun(sandbox, 'agents:sync', '--dry-run');
        assert.strictEqual(preview.code, 0, preview.output);
        yield* expectFiles(sandbox.dir, before);

        const synced = yield* bunRun(sandbox, 'agents:sync');
        assert.strictEqual(synced.code, 0, synced.output);
        const after = yield* snapshot(sandbox.dir);

        const written = Array.filter(
          Array.dedupe([...Record.keys(before), ...Record.keys(after)]),
          (file) => before[file] !== after[file],
        );

        assert.isNotEmpty(written);

        for (const file of written) assert.match(file, IS_GENERATED, file);
        yield* expectFiles(sandbox.home, {});

        const ids = ['cloudflare-observability', 'bun-tool', 'docs'];
        const claude = jsonServers(after['.mcp.json']);
        assert.deepStrictEqual(Record.keys(claude), ids);
        assert.deepStrictEqual(claude.docs, {
          type: 'http',
          url: 'https://docs.example.com/mcp',
        });
        const antigravity = jsonServers(after['.agents/mcp_config.json']);
        assert.deepStrictEqual(Record.keys(antigravity), ids);
        assert.deepStrictEqual(antigravity['cloudflare-observability'], {
          serverUrl: CLOUDFLARE_OBSERVABILITY_MCP,
        });
        assert.deepStrictEqual(antigravity['bun-tool'], {
          command: 'bun',
          args: ['run', 'scripts/mcp.ts'],
        });

        const codex = Result.getSuccess(
          Toml.parse(after['.codex/config.toml'] ?? ''),
        ).pipe(
          Option.flatMap(Schema.decodeUnknownOption(Schema.Json)),
          Option.filter(isJsonRecord),
          Option.getOrElse((): JsonRecord => ({})),
        );

        assert.strictEqual(codex.model, 'gpt-5');
        assert.deepStrictEqual(servers(codex, 'profiles').fast, {
          model: 'o4',
        });
        const codexServers = servers(codex, 'mcp_servers');
        assert.deepStrictEqual(Record.keys(codexServers), ids);
        assert.deepInclude(codexServers.docs, {
          http_headers: { 'X-Client': 'codex' },
        });

        for (const root of ['.claude/skills', '.agents/skills']) {
          assert.include(
            after[`${root}/greet/SKILL.md`],
            'references/guide.md',
          );
          assert.strictEqual(
            after[`${root}/greet/references/guide.md`],
            SKILL_GUIDE,
          );
          // OpenSpec's skills share the folder and are left as shoemaker wrote them.
          const openspec = `${root}/openspec-propose/SKILL.md`;
          assert.isDefined(before[openspec]);
          assert.strictEqual(after[openspec], before[openspec]);
        }

        const again = yield* bunRun(sandbox, 'agents:sync');
        assert.strictEqual(again.code, 0, again.output);
        yield* expectFiles(sandbox.dir, after);
        const check = yield* bunRun(sandbox, 'agents:check');
        assert.strictEqual(check.code, 0, check.output);
      }).pipe(Effect.provide(BunServices.layer)),
    120_000,
  );

  it.effect(
    'agents:check fails on drift without writing, and regeneration clears it',
    () =>
      Effect.gen(function* () {
        const sandbox = yield* setup;
        yield* expectScript(sandbox, true, 'agents:sync');
        const clean = yield* snapshot(sandbox.dir);

        const drifts = [
          // A stale definition.
          [
            '.mcp.json',
            String.replace(
              'https://docs.example.com/mcp',
              'https://old.example.com/mcp',
            )(clean['.mcp.json'] ?? ''),
          ],
          // A server one harness declares on its own.
          [
            '.codex/config.toml',
            `${clean['.codex/config.toml'] ?? ''}\n[mcp_servers.native-only]\ncommand = "x"\n`,
          ],
        ] as const;

        for (const [file, content] of drifts) {
          yield* writeText(sandbox.dir, file, content);
          const drifted = yield* snapshot(sandbox.dir);
          const check = yield* bunRun(sandbox, 'agents:check');
          assert.notStrictEqual(check.code, 0, file);
          yield* expectFiles(sandbox.dir, drifted, file);
          yield* expectScript(sandbox, true, 'agents:sync');
          yield* expectFiles(sandbox.dir, clean, file);
        }

        // An active skill's companion file gone missing.
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fs.remove(
          path.join(sandbox.dir, '.agents/skills/greet/references/guide.md'),
        );
        const missing = yield* snapshot(sandbox.dir);
        yield* expectScript(sandbox, false, 'agents:check');
        yield* expectFiles(sandbox.dir, missing);
        yield* expectScript(sandbox, true, 'agents:sync');
        yield* expectScript(sandbox, true, 'agents:check');
      }).pipe(Effect.provide(BunServices.layer)),
    120_000,
  );

  it.effect(
    'a reviewed import brings a harness-native server into every harness',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const sandbox = yield* setup;
        yield* expectScript(sandbox, true, 'agents:sync');
        // What `codex mcp add` leaves behind.
        const codexPath = path.join(sandbox.dir, '.codex/config.toml');
        yield* fs.writeFileString(
          codexPath,
          `${yield* fs.readFileString(codexPath)}\n[mcp_servers.added]\ncommand = "bunx"\nargs = ["added-mcp"]\n`,
        );
        yield* expectScript(sandbox, false, 'agents:check');

        // The README's import steps.
        const scratchDir = yield* fs.makeTempDirectoryScoped();

        const imported = yield* exec(
          sandbox,
          [
            path.join(CLI, 'node_modules/.bin/rulesync'),
            'import',
            '--targets',
            'codexcli',
            '--features',
            'mcp,skills',
            '--output-root',
            sandbox.dir,
          ],
          scratchDir,
        );

        assert.strictEqual(imported.code, 0, imported.output);

        const importedSource = yield* fs.readFileString(
          path.join(scratchDir, MCP_SOURCE),
        );

        const candidate = jsonServers(importedSource);
        assert.deepStrictEqual(candidate.added, {
          command: 'bunx',
          args: ['added-mcp'],
        });
        // The reviewer keeps it.
        const sourcePath = path.join(sandbox.dir, MCP_SOURCE);
        const source = yield* fs.readFileString(sourcePath);
        yield* fs.writeFileString(
          sourcePath,
          String.replace(
            '    "docs": {',
            '    "added": { "type": "stdio", "command": "bunx", "args": ["added-mcp"] },\n    "docs": {',
          )(source),
        );

        yield* expectScript(sandbox, true, 'agents:sync');
        const check = yield* bunRun(sandbox, 'agents:check');
        assert.strictEqual(check.code, 0, check.output);
        const after = yield* snapshot(sandbox.dir);
        assert.property(jsonServers(after['.mcp.json']), 'added');
        assert.property(jsonServers(after['.agents/mcp_config.json']), 'added');
      }).pipe(Effect.provide(BunServices.layer)),
    120_000,
  );

  it.effect(
    'adopting imports each harness on its own and leaves native files until a sync',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* scratch();
        const home = yield* fs.makeTempDirectoryScoped();

        const sandbox: Sandbox = {
          dir,
          home,
          path: yield* searchPath(path.join(CLI, 'node_modules/.bin')),
        };

        const { agentToolingSync: _on, ...older } = config.features;

        const olderText = yield* renderConfigFile({
          ...config,
          features: older,
        });

        yield* writeText(dir, 'shoemaker.config.ts', olderText);
        yield* run(['sync', '--allow-dirty', '--cwd', dir], []);

        // A repo from before the feature: each harness has its own servers,
        // `shared` differs between them, and each skill root its own skill.
        const nativeJson = yield* jsonFiles({
          '.mcp.json': {
            mcpServers: {
              'cloudflare-observability': {
                type: 'http',
                url: CLOUDFLARE_OBSERVABILITY_MCP,
              },
              'claude-only': { type: 'stdio', command: 'claude-mcp' },
              shared: { type: 'http', url: 'https://a.example.com/mcp' },
            },
          },
          '.agents/mcp_config.json': {
            mcpServers: {
              'antigravity-only': { command: 'antigravity-mcp' },
              shared: { serverUrl: 'https://b.example.com/mcp' },
            },
          },
        });

        const native = {
          ...nativeJson,
          '.codex/config.toml':
            'model = "gpt-5"\n\n[mcp_servers.codex-only]\ncommand = "codex-mcp"\n\n[mcp_servers.shared]\nurl = "https://a.example.com/mcp"\n',
          '.claude/skills/claude-skill/SKILL.md':
            '---\nname: claude-skill\ndescription: From Claude Code.\n---\n\nBody.\n',
          '.agents/skills/agents-skill/SKILL.md':
            '---\nname: agents-skill\ndescription: From Codex.\n---\n\nBody.\n',
        };

        for (const [file, content] of Record.toEntries(native)) {
          yield* writeText(dir, file, content);
        }

        const configText = yield* renderConfigFile(config);
        yield* writeText(dir, 'shoemaker.config.ts', configText);
        yield* run(['sync', '--allow-dirty', '--cwd', dir], []);
        const adopted = yield* snapshot(dir);

        for (const [file, content] of Record.toEntries(native)) {
          assert.strictEqual(adopted[file], content, file);
        }

        const rulesync = path.join(CLI, 'node_modules/.bin/rulesync');

        const importInto = (target: string, features: string) =>
          Effect.gen(function* () {
            const into = yield* fs.makeTempDirectoryScoped();

            const result = yield* exec(
              sandbox,
              [
                rulesync,
                'import',
                '--targets',
                target,
                '--features',
                features,
                '--output-root',
                dir,
              ],
              into,
            );

            assert.strictEqual(result.code, 0, result.output);

            return yield* snapshot(path.join(into, '.rulesync'));
          });

        const claude = yield* importInto('claudecode', 'mcp,skills');
        const antigravity = yield* importInto('antigravity-cli', 'mcp');
        const codex = yield* importInto('codexcli', 'mcp,skills');

        const ids = (imported: Readonly<Record<string, string>>) =>
          Record.keys(jsonServers(imported['mcp.jsonc']));

        assert.includeMembers(ids(claude), ['claude-only', 'shared']);
        assert.notInclude(ids(claude), 'codex-only');
        assert.includeMembers(ids(antigravity), ['antigravity-only', 'shared']);
        assert.includeMembers(ids(codex), ['codex-only', 'shared']);
        // The same name, declared differently, shows before anything merges.
        assert.notDeepEqual(
          jsonServers(claude['mcp.jsonc']).shared,
          jsonServers(antigravity['mcp.jsonc']).shared,
        );
        assert.property(claude, 'skills/claude-skill/SKILL.md');
        assert.property(codex, 'skills/agents-skill/SKILL.md');
        assert.notProperty(claude, 'skills/agents-skill/SKILL.md');
        // OpenSpec's skills come in too, and the steps say to skip them.
        assert.property(codex, 'skills/openspec-propose/SKILL.md');

        // Importing wrote nothing in the repo.
        yield* expectFiles(dir, adopted);
        yield* expectFiles(home, {});
      }).pipe(Effect.provide(BunServices.layer)),
    120_000,
  );
});
