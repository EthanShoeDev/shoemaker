import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Predicate,
  Record as Rec,
  Result,
  Schema,
  String as Str,
} from 'effect';
import { Json5 } from 'effect/encoding';

import { renderConfigFile } from '../../../src/config/render.ts';
import {
  defaultConfig,
  type ShoemakerConfig,
} from '../../../src/config/schema.ts';
import { readLock } from '../../../src/engine/lock.ts';
import { makeRepo } from '../../../src/engine/repo-live.ts';
import {
  MCP_SOURCE,
  RULESYNC_PACKAGE,
} from '../../../src/generators/root/agent-tooling.ts';
import { CLOUDFLARE_OBSERVABILITY_MCP } from '../../../src/generators/root/mcp.ts';
import { versions } from '../../../src/versions.ts';
import { readText, run, scratch, writeText } from '../../commands/helpers.ts';
import { record } from '../files.ts';
import { render } from './fixtures.ts';

const RootManifest = Schema.fromJsonString(
  Schema.Struct({
    workspaces: Schema.Struct({
      catalog: Schema.Record(Schema.String, Schema.String),
    }),
  }),
);

const withCloudflare = (config: ShoemakerConfig): ShoemakerConfig => ({
  ...config,
  infra: {
    kind: 'alchemy',
    deploy: 'none',
    state: 'local',
    providers: ['cloudflare'],
  },
});

const config = withCloudflare(defaultConfig('sample'));
const { agentToolingSync: _on, ...older } = config.features;
const withFeatures = (features: ShoemakerConfig['features']) => ({
  ...config,
  features,
});

// The server IDs under `mcpServers`, in file order.
const serverIds = (text: string) => {
  const parsed = Json5.parse(text);
  assert.isTrue(Result.isSuccess(parsed), 'valid JSONC');
  const servers = Result.isSuccess(parsed)
    ? (parsed.success as { readonly mcpServers?: unknown }).mcpServers
    : undefined;
  return Predicate.isObject(servers) ? Rec.keys(servers) : [];
};

const sync = (dir: string, next: ShoemakerConfig) =>
  Effect.gen(function* () {
    yield* writeText(dir, 'shoemaker.config.ts', renderConfigFile(next));
    const out: Array<string> = [];
    yield* run(['sync', '--allow-dirty', '--cwd', dir], out);
    return out;
  });

const exists = (dir: string, file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return yield* fs.exists(path.join(dir, file));
  });

const lockedPaths = (dir: string) =>
  Effect.gen(function* () {
    const repo = yield* makeRepo(dir);
    const lock = yield* readLock(repo);
    return Rec.keys(lock?.files ?? {});
  });

describe('agent tooling sync', () => {
  it.effect('pins the same Rulesync in this repo', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const text = yield* fs.readFileString(
        path.resolve(import.meta.dirname, '../../../../../package.json'),
      );
      const root = yield* Schema.decodeEffect(RootManifest)(text);
      assert.strictEqual(
        root.workspaces.catalog[RULESYNC_PACKAGE],
        versions[RULESYNC_PACKAGE],
      );
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it('provisions the config, sources and scripts for the three harnesses', () => {
    const { files, text, json, file } = render(config);
    assert.isTrue(config.features.agentToolingSync);
    const rulesync = Result.getOrUndefined(Json5.parse(text('rulesync.jsonc')));
    assert.isTrue(Predicate.isObject(rulesync));
    const settings = Predicate.isObject(rulesync) ? rulesync : {};
    assert.deepStrictEqual(settings.targets, {
      claudecode: ['mcp', 'skills'],
      'antigravity-cli': ['mcp'],
      codexcli: ['mcp', 'skills'],
    });
    assert.strictEqual(settings.global, false);
    assert.strictEqual(settings.delete, false);
    assert.strictEqual(settings.preserveUnownedMcpServers, false);
    assert.include(
      text('rulesync.jsonc'),
      `/v${versions[RULESYNC_PACKAGE]}/config-schema.json`,
    );
    assert.strictEqual(file(MCP_SOURCE).strategy, 'managed');
    assert.deepStrictEqual(serverIds(text(MCP_SOURCE)), [
      'cloudflare-observability',
    ]);
    assert.include(text(MCP_SOURCE), CLOUDFLARE_OBSERVABILITY_MCP);
    assert.strictEqual(file('.rulesync/skills/.gitkeep').strategy, 'seed');

    const root = json('package.json');
    assert.strictEqual(
      record(root.devDependencies)[RULESYNC_PACKAGE],
      'catalog:',
    );
    const scripts = record(root.scripts);
    assert.strictEqual(
      scripts['agents:sync'],
      'rulesync generate --input-roots .rulesync --output-roots .',
    );
    assert.strictEqual(
      scripts['agents:check'],
      'shoemaker check agent-mcp && rulesync generate --check --input-roots .rulesync --output-roots .',
    );
    // Rulesync writes .mcp.json now; shoemaker leaves it alone.
    assert.notInclude(
      Arr.map(files, (f) => f.path),
      '.mcp.json',
    );
    for (const ignored of [MCP_SOURCE, '.mcp.json', '.codex/config.toml']) {
      assert.include(text('oxfmt.config.ts'), `'${ignored}'`);
    }
  });

  it('runs agents:check in the root lint check of both task runners', () => {
    const turbo = render(config).json('turbo.jsonc');
    const tasks = record(turbo.tasks);
    assert.include(
      record(tasks['//#lint:check:root']).dependsOn,
      '//#agents:check',
    );
    assert.include(record(tasks['//#agents:check']).inputs, '.rulesync/**');
    const nx = render({ ...config, taskRunner: 'nx' }).json('project.json');
    const targets = record(nx.targets);
    assert.include(
      record(targets['lint:check:root']).dependsOn,
      'agents:check',
    );
    // CI runs the root lint check, so it runs agents:check.
    assert.include(
      render(config).text('.github/workflows/ci.yml'),
      "'//#lint:check:root'",
    );
    assert.include(
      render({ ...config, taskRunner: 'nx' }).text('.github/workflows/ci.yml'),
      ':lint:check:root',
    );
  });

  it('documents sources, commands and the import workflow in AGENTS.md', () => {
    const agents = render(config).text('AGENTS.md');
    for (const expected of [
      '.rulesync/mcp.jsonc',
      '.rulesync/skills/',
      'bun run agents:sync',
      'bun run agents:sync --dry-run',
      'bun run agents:check',
      'rulesync" import',
      'diff -ru .rulesync',
    ]) {
      assert.include(agents, expected);
    }
  });

  it('keeps the legacy .mcp.json when off, absent or without agents', () => {
    for (const features of [
      older,
      { ...older, agentToolingSync: false },
      { ...config.features, agents: false },
    ]) {
      const { files, text, json } = render(withFeatures(features));
      const paths = Arr.map(files, (f) => f.path);
      assert.notInclude(paths, 'rulesync.jsonc');
      assert.notInclude(paths, MCP_SOURCE);
      assert.notInclude(
        record(record(json('turbo.jsonc').tasks)['//#lint:check:root'])
          .dependsOn,
        '//#agents:check',
      );
      assert.notProperty(record(json('package.json').scripts), 'agents:sync');
      if (features.agents) {
        assert.include(paths, '.mcp.json');
        assert.notInclude(text('AGENTS.md'), '.rulesync');
      } else {
        assert.notInclude(paths, '.mcp.json');
      }
    }
  });
});

describe('agent tooling sync on disk', () => {
  it.effect(
    'init writes the option and lists generation after install',
    () =>
      Effect.gen(function* () {
        const on = yield* scratch('on');
        const out: Array<string> = [];
        yield* run(['init', '--yes', '--no-git', on], out);
        const written = yield* readText(on, 'shoemaker.config.ts');
        assert.include(written, 'agentToolingSync: true');
        const lines = Arr.flatMap(out, (entry) => Str.split(entry, '\n'));
        const steps = Arr.filter(lines, (line) =>
          /bun (?:install|run agents:sync)/u.test(line),
        );
        assert.deepStrictEqual(Arr.map(steps, Str.trim), [
          'bun install',
          'bun run agents:sync',
        ]);

        const off = yield* scratch('off');
        const plain: Array<string> = [];
        yield* run(
          ['init', '--yes', '--no-git', '--extras', 'vscode', off],
          plain,
        );
        assert.notInclude(Arr.join(plain, '\n'), 'agents:sync');
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );

  it.effect(
    'enabling retires .mcp.json without touching it or the skill folders',
    () =>
      Effect.gen(function* () {
        const dir = yield* scratch();
        yield* sync(dir, withFeatures(older));
        const before = yield* readText(dir, '.mcp.json');
        assert.include(before, CLOUDFLARE_OBSERVABILITY_MCP);
        const legacyLock = yield* lockedPaths(dir);
        assert.include(legacyLock, '.mcp.json');
        const skill = '---\nname: mine\ndescription: x\n---\n';
        const skills = [
          '.claude/skills/mine/SKILL.md',
          '.agents/skills/mine/SKILL.md',
        ];
        for (const file of skills) yield* writeText(dir, file, skill);

        yield* sync(dir, config);
        const after = yield* readText(dir, '.mcp.json');
        assert.strictEqual(after, before);
        const lock = yield* lockedPaths(dir);
        assert.notInclude(lock, '.mcp.json');
        for (const file of skills) {
          const text = yield* readText(dir, file);
          assert.strictEqual(text, skill, file);
        }
        const source = yield* exists(dir, MCP_SOURCE);
        assert.isTrue(source);
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );

  it.effect(
    'provider toggles keep the servers written around the region',
    () =>
      Effect.gen(function* () {
        const dir = yield* scratch();
        yield* sync(dir, config);
        const generated = yield* readText(dir, MCP_SOURCE);
        // A project server after the region, as the file's header asks.
        const withDocs = Str.replace(
          '// shoemaker:end mcp-servers\n',
          '// shoemaker:end mcp-servers\n    "docs": { "type": "http", "url": "https://docs.example.com/mcp" },\n',
        )(generated);
        yield* writeText(dir, MCP_SOURCE, withDocs);

        yield* sync(dir, { ...config, infra: { kind: 'none' } });
        const off = yield* readText(dir, MCP_SOURCE);
        assert.deepStrictEqual(serverIds(off), ['docs']);

        yield* sync(dir, config);
        const on = yield* readText(dir, MCP_SOURCE);
        assert.deepStrictEqual(serverIds(on), [
          'cloudflare-observability',
          'docs',
        ]);
        yield* run(['sync', '--check', '--allow-dirty', '--cwd', dir], []);
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );

  it.effect(
    'disabling drops the check and leaves every file in place',
    () =>
      Effect.gen(function* () {
        const dir = yield* scratch();
        yield* sync(dir, config);
        // What `bun run agents:sync` would have written.
        const native = {
          '.mcp.json': `{\n  "mcpServers": {\n    "cloudflare-observability": {\n      "type": "http",\n      "url": "${CLOUDFLARE_OBSERVABILITY_MCP}"\n    }\n  }\n}\n`,
          '.agents/mcp_config.json': `{\n  "mcpServers": {\n    "cloudflare-observability": {\n      "serverUrl": "${CLOUDFLARE_OBSERVABILITY_MCP}"\n    }\n  }\n}\n`,
          '.codex/config.toml': `[mcp_servers.cloudflare-observability]\nurl = "${CLOUDFLARE_OBSERVABILITY_MCP}"\n`,
        };
        for (const [file, content] of Rec.toEntries(native)) {
          yield* writeText(dir, file, content);
        }

        yield* sync(dir, withFeatures({ ...older, agentToolingSync: false }));
        const turbo = yield* readText(dir, 'turbo.jsonc');
        assert.notInclude(turbo, 'agents:check');
        for (const file of ['rulesync.jsonc', MCP_SOURCE]) {
          const kept = yield* exists(dir, file);
          assert.isTrue(kept, file);
        }
        for (const [file, content] of Rec.toEntries(native)) {
          const text = yield* readText(dir, file);
          assert.strictEqual(text, content, file);
        }
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );
});
