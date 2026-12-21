import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option, Record, Schema, String } from 'effect';

import { JsonText } from '../../src/engine/json.ts';
import type { Lock } from '../../src/engine/lock.ts';
import {
  type Action,
  fingerprint,
  lockEntry,
  makePlan,
  nextLock,
  ownedSet,
  type Plan,
} from '../../src/engine/plan.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { GeneratedFile, type RenderedFile } from '../../src/engine/types.ts';
import { jsonMerge, region } from '../../src/generators/shared.ts';

const file = (
  path: string,
  content: string,
  strategy: 'owned' | 'seed' | 'managed' = 'owned',
) => GeneratedFile.Text({ path, content, strategy });

const lockOf = Effect.fnUntraced(function* (
  entries: ReadonlyArray<readonly [RenderedFile, string]>,
) {
  const files = yield* Effect.forEach(
    entries,
    ([generated, written]) =>
      Effect.map(
        lockEntry(generated, written),
        (entry) => [generated.path, entry] as const,
      ),
    { concurrency: 1 },
  );

  return {
    cliVersion: '0.0.0',
    files: Record.fromEntries(files),
  } satisfies Lock;
});

const actions = (plan: Plan) =>
  Record.fromEntries(Array.map(plan.files, (f) => [f.path, f.action] as const));

const actionOf = (plan: Plan, path: string): Action | undefined =>
  Option.getOrUndefined(Array.findFirst(plan.files, (f) => f.path === path))
    ?.action;

describe('plan', () => {
  it.effect('classifies all six states', () =>
    Effect.gen(function* () {
      const files = [
        file('new.txt', 'new\n'),
        file('same.txt', 'same\n'),
        file('safe.txt', 'v2\n'),
        file('edited.txt', 'v2\n'),
        file('adopted.txt', 'v2\n'),
        file('README.md', '# seed\n', 'seed'),
      ];

      const repo = makeMemoryRepo({
        'same.txt': 'same\n',
        'safe.txt': 'v1\n',
        'edited.txt': 'v1 plus a hand edit\n',
        'adopted.txt': 'theirs\n',
        'README.md': '# my readme\n',
      });

      const lock = yield* lockOf([
        [file('same.txt', 'same\n'), 'same\n'],
        [file('safe.txt', 'v1\n'), 'v1\n'],
        [file('edited.txt', 'v1\n'), 'v1\n'],
      ]);

      const plan = yield* makePlan(repo, files, lock);
      assert.deepStrictEqual(actions(plan), {
        'new.txt': 'create',
        'same.txt': 'unchanged',
        'safe.txt': 'update',
        'edited.txt': 'conflict',
        'adopted.txt': 'untracked',
        'README.md': 'skip',
      });
    }),
  );

  it.effect('--force globs take the generated version for blocked files', () =>
    Effect.gen(function* () {
      const files = [file('a/x.txt', 'gen\n'), file('b/y.txt', 'gen\n')];
      const repo = makeMemoryRepo({ 'a/x.txt': 'mine\n', 'b/y.txt': 'mine\n' });
      const plan = yield* makePlan(repo, files, undefined, { force: ['a/**'] });

      const forced = Option.getOrUndefined(
        Array.findFirst(plan.files, (f) => f.path === 'a/x.txt'),
      );

      assert.strictEqual(forced?.action, 'update');
      assert.strictEqual(forced?.forced, true);
      assert.strictEqual(actionOf(plan, 'b/y.txt'), 'untracked');
    }),
  );

  it.effect(
    'never drops a list entry from a json-merge file it has no baseline for',
    () =>
      Effect.gen(function* () {
        const manifest = (workspaces: ReadonlyArray<string>) =>
          jsonMerge('package.json', { workspaces });

        const generated = manifest(['apps/*', 'packages/*']);

        const text = Effect.fnUntraced(function* (
          workspaces: ReadonlyArray<string>,
        ) {
          const json = yield* Schema.encodeUnknownEffect(JsonText)({
            name: 'x',
            workspaces,
          });

          return `${json}\n`;
        });

        const disk = Effect.fnUntraced(function* (
          workspaces: ReadonlyArray<string>,
        ) {
          const content = yield* text(workspaces);

          return makeMemoryRepo({ 'package.json': content });
        });

        const extended = ['apps/*', 'packages/*', 'tools/*'];
        const force = { force: ['**'] };

        const extendedRepo = yield* disk(extended);

        const adopted = yield* makePlan(
          extendedRepo,
          [generated],
          undefined,
          force,
        );

        const clash = adopted.files[0];
        assert.strictEqual(clash?.action, 'conflict');
        assert.include(clash?.reason, '/workspaces: "tools/*"');
        assert.isUndefined(clash?.forced);

        // Adding entries drops nothing, so --force applies.
        const shortRepo = yield* disk(['apps/*']);
        const grown = yield* makePlan(shortRepo, [generated], undefined, force);
        assert.strictEqual(actionOf(grown, 'package.json'), 'update');

        // Owned files are shoemaker's whole: --force still replaces them.
        const turbo = file('turbo.jsonc', '{ "globalEnv": ["CI"] }\n');

        const owned = yield* makePlan(
          makeMemoryRepo({ 'turbo.jsonc': '{ "globalEnv": ["CI", "TZ"] }\n' }),
          [turbo],
          undefined,
          force,
        );

        assert.strictEqual(actionOf(owned, 'turbo.jsonc'), 'update');

        // With a baseline the list is shoemaker's own, so it may shorten it.
        const trackedRepo = yield* disk(extended);
        const written = yield* text(extended);
        const baseline = yield* lockOf([[manifest(extended), written]]);
        const tracked = yield* makePlan(trackedRepo, [generated], baseline);
        assert.strictEqual(actionOf(tracked, 'package.json'), 'update');
      }),
  );

  it.effect('formats TypeScript before comparing', () =>
    Effect.gen(function* () {
      const repo = makeMemoryRepo({ 'a.ts': 'export const a = { b: 1 };\n' });

      const plan = yield* makePlan(
        repo,
        [file('a.ts', 'export const a = {b:1}')],
        undefined,
      );

      assert.strictEqual(actionOf(plan, 'a.ts'), 'unchanged');
    }),
  );

  describe('managed', () => {
    const generated = (body: string) =>
      file(
        'AGENTS.md',
        `# Agents\n\n${region('rules', body, '<!--')}\n`,
        'managed',
      );

    const onDisk = (body: string) =>
      `# My agents\n\nuser notes\n\n${region('rules', body, '<!--')}\n\nmore notes\n`;

    it.effect('ignores edits outside regions', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ 'AGENTS.md': onDisk('v1') });
        const lock = yield* lockOf([[generated('v1'), onDisk('v1')]]);
        const plan = yield* makePlan(repo, [generated('v1')], lock);
        assert.strictEqual(actionOf(plan, 'AGENTS.md'), 'unchanged');
      }),
    );

    it.effect('updates region bodies when they match the baseline', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ 'AGENTS.md': onDisk('v1') });
        const lock = yield* lockOf([[generated('v1'), onDisk('v1')]]);
        const plan = yield* makePlan(repo, [generated('v2')], lock);
        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'update');
        assert.strictEqual(planned?.after, onDisk('v2'));
      }),
    );

    it.effect('conflicts on a hand-edited region body', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ 'AGENTS.md': onDisk('v1 edited') });
        const lock = yield* lockOf([[generated('v1'), onDisk('v1')]]);
        const plan = yield* makePlan(repo, [generated('v2')], lock);
        assert.strictEqual(actionOf(plan, 'AGENTS.md'), 'conflict');
      }),
    );

    it.effect('conflicts when a region is missing on disk', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ 'AGENTS.md': '# no regions\n' });
        const lock = yield* lockOf([[generated('v1'), onDisk('v1')]]);
        const plan = yield* makePlan(repo, [generated('v1')], lock);
        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'conflict');
        assert.include(planned?.reason ?? '', 'rules');
      }),
    );
  });

  describe('a file that was owned and is now managed', () => {
    const owned = file('.envrc', 'use flake\n');

    const managed = file(
      '.envrc',
      `${region('dev-shell', 'use flake', '#')}\n`,
      'managed',
    );

    it.effect('replaces the untouched owned file with one region', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ '.envrc': 'use flake\n' });
        const lock = yield* lockOf([[owned, 'use flake\n']]);
        const plan = yield* makePlan(repo, [managed], lock);
        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'update');
        assert.strictEqual(planned?.after, managed.content);
        assert.lengthOf(
          Array.filter(String.split(planned?.after ?? '', '\n'), (line) =>
            String.includes('use flake')(line),
          ),
          1,
        );
      }),
    );

    it.effect('conflicts when the owned file was edited, writing nothing', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({
          '.envrc': 'use flake\neval "$(varlock load)"\n',
        });

        const lock = yield* lockOf([[owned, 'use flake\n']]);
        const plan = yield* makePlan(repo, [managed], lock);
        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'conflict');
        assert.include(planned?.reason ?? '', 'now manages');
      }),
    );

    it.effect('--force writes the managed file over an edited one', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({
          '.envrc': 'use flake\neval "$(varlock load)"\n',
        });

        const lock = yield* lockOf([[owned, 'use flake\n']]);

        const plan = yield* makePlan(repo, [managed], lock, {
          force: ['.envrc'],
        });

        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'update');
        assert.strictEqual(planned?.after, managed.content);
      }),
    );
  });

  describe('json-merge', () => {
    const owned = (version: string) =>
      jsonMerge('config.json', { name: 'x', scripts: { build: version } });

    const disk = (build: string, extra = '') =>
      `{\n  "name": "x",\n  "scripts": {\n    "build": "${build}"${extra}\n  }\n}\n`;

    it.effect('keeps user keys and counts them as unchanged', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({
          'config.json': disk('tsdown', ',\n    "mine": "echo"'),
        });

        const lock = yield* lockOf([[owned('tsdown'), disk('tsdown')]]);
        const plan = yield* makePlan(repo, [owned('tsdown')], lock);
        assert.strictEqual(actionOf(plan, 'config.json'), 'unchanged');
      }),
    );

    it.effect('updates owned keys and preserves user keys', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({
          'config.json': disk('tsdown', ',\n    "mine": "echo"'),
        });

        const lock = yield* lockOf([[owned('tsdown'), disk('tsdown')]]);
        const plan = yield* makePlan(repo, [owned('tsdown --watch')], lock);
        const planned = plan.files[0];
        assert.strictEqual(planned?.action, 'update');
        assert.strictEqual(
          planned?.after,
          disk('tsdown --watch', ',\n    "mine": "echo"'),
        );
      }),
    );

    const manifest = (build: string) =>
      jsonMerge('package.json', {
        name: 'x',
        version: '0.0.0',
        scripts: { build },
        dependencies: { a: '^1.0.0' },
      });

    const manifestOnDisk = (version: string, build: string) =>
      `{\n  "name": "x",\n  "version": "${version}",\n  "scripts": {\n    "build": "${build}"\n  },\n  "dependencies": {\n    "a": "^1.0.0"\n  }\n}\n`;

    it.effect('keeps a package version changesets raised', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({
          'package.json': manifestOnDisk('0.2.0', 'tsdown'),
        });

        const lock = yield* lockOf([
          [manifest('tsdown'), manifestOnDisk('0.0.0', 'tsdown')],
        ]);

        const same = yield* makePlan(repo, [manifest('tsdown')], lock);
        assert.strictEqual(actionOf(same, 'package.json'), 'unchanged');
        const plan = yield* makePlan(repo, [manifest('tsdown -w')], lock);
        assert.strictEqual(plan.files[0]?.action, 'update');
        assert.strictEqual(
          plan.files[0]?.after,
          manifestOnDisk('0.2.0', 'tsdown -w'),
        );
      }),
    );

    it.effect('accepts locks that hashed the package version exactly', () =>
      Effect.gen(function* () {
        const written = manifestOnDisk('0.0.0', 'tsdown');
        const owned = ownedSet(manifest('tsdown')) ?? [];
        const repo = makeMemoryRepo({ 'package.json': written });

        const sha = yield* fingerprint(
          'json-merge',
          'package.json',
          written,
          { owned },
          'dependencies',
        );

        const lock: Lock = {
          cliVersion: '0.0.0',
          files: {
            'package.json': { strategy: 'json-merge', sha256: sha, owned },
          },
        };

        const plan = yield* makePlan(repo, [manifest('tsdown -w')], lock);
        assert.strictEqual(actionOf(plan, 'package.json'), 'update');
      }),
    );

    it.effect('conflicts when an owned value was hand-edited', () =>
      Effect.gen(function* () {
        const repo = makeMemoryRepo({ 'config.json': disk('custom build') });
        const lock = yield* lockOf([[owned('tsdown'), disk('tsdown')]]);
        const plan = yield* makePlan(repo, [owned('tsdown --watch')], lock);
        assert.strictEqual(actionOf(plan, 'config.json'), 'conflict');
      }),
    );
  });

  it.effect(
    'next lock refreshes written files and keeps blocked baselines',
    () =>
      Effect.gen(function* () {
        const files = [file('a.txt', 'a\n'), file('b.txt', 'b2\n')];
        const repo = makeMemoryRepo({ 'b.txt': 'edited\n', 'gone.txt': 'x' });

        const previous = yield* lockOf([
          [file('b.txt', 'b1\n'), 'b1\n'],
          [file('gone.txt', 'x'), 'x'],
        ]);

        const plan = yield* makePlan(repo, files, previous);
        assert.deepStrictEqual(plan.orphans, ['gone.txt']);
        const next = yield* nextLock(previous, plan, '9.9.9');
        assert.strictEqual(next.cliVersion, '9.9.9');
        assert.deepStrictEqual(
          Array.sort(Record.keys(next.files), String.Order),
          ['a.txt', 'b.txt'],
        );
        assert.deepStrictEqual(next.files['b.txt'], previous.files['b.txt']);
      }),
  );
});

describe('an app changes kind', () => {
  const seed = (path: string, content: string) => file(path, content, 'seed');

  // What the old kind (tanstack-start) wrote, as the lock recorded it.
  const tanstackStartLock = Effect.gen(function* () {
    const lock = yield* lockOf([
      [seed('apps/site/styles.txt', 'tanstack styles\n'), 'tanstack styles\n'],
      [seed('apps/site/readme.txt', 'tanstack readme\n'), 'tanstack readme\n'],
      [seed('apps/site/deleted.txt', 'tanstack\n'), 'tanstack\n'],
      [seed('apps/site/main.txt', 'tanstack main\n'), 'tanstack main\n'],
      [seed('apps/site/edited-main.txt', 'tanstack\n'), 'tanstack\n'],
      [seed('apps/other/keep.txt', 'other\n'), 'other\n'],
    ]);

    return {
      ...lock,
      apps: { site: 'tanstack-start', other: 'tanstack-start' },
    };
  });

  // What the new kind (effect-ui) generates.
  const effectUi = [
    seed('apps/site/styles.txt', 'effect-ui styles\n'),
    seed('apps/site/readme.txt', 'effect-ui readme\n'),
    seed('apps/site/deleted.txt', 'effect-ui\n'),
    seed('apps/other/keep.txt', 'other v2\n'),
  ];

  const disk = {
    'apps/site/styles.txt': 'tanstack styles\n',
    'apps/site/readme.txt': 'tanstack readme, edited\n',
    'apps/site/main.txt': 'tanstack main\n',
    'apps/site/edited-main.txt': 'tanstack, edited\n',
    'apps/other/keep.txt': 'other\n',
  };

  const apps = { site: 'effect-ui', other: 'tanstack-start' };

  it.effect('replaces untouched starter files and keeps edited ones', () =>
    Effect.gen(function* () {
      const lock = yield* tanstackStartLock;

      const plan = yield* makePlan(makeMemoryRepo(disk), effectUi, lock, {
        apps,
      });

      assert.deepStrictEqual(plan.kindChanges, [
        { app: 'site', from: 'tanstack-start', to: 'effect-ui' },
      ]);
      assert.deepStrictEqual(actions(plan), {
        'apps/site/styles.txt': 'update',
        'apps/site/readme.txt': 'conflict',
        // Deleted under the old kind: the new kind's version is written.
        'apps/site/deleted.txt': 'create',
        // An app that kept its kind keeps its starter files.
        'apps/other/keep.txt': 'skip',
      });
      assert.deepStrictEqual(plan.removed, ['apps/site/main.txt']);
      assert.deepStrictEqual(plan.orphans, ['apps/site/edited-main.txt']);
    }),
  );

  it.effect('--force takes the new kind for edited starter files', () =>
    Effect.gen(function* () {
      const lock = yield* tanstackStartLock;

      const plan = yield* makePlan(makeMemoryRepo(disk), effectUi, lock, {
        apps,
        force: ['apps/site/**'],
      });

      assert.strictEqual(actionOf(plan, 'apps/site/readme.txt'), 'update');
    }),
  );

  it.effect('the lock keeps the old kind until no file is blocked', () =>
    Effect.gen(function* () {
      const lock = yield* tanstackStartLock;

      const blocked = yield* makePlan(makeMemoryRepo(disk), effectUi, lock, {
        apps,
      });

      const pending = yield* nextLock(lock, blocked, '0.0.0');
      assert.deepStrictEqual(pending.apps, {
        site: 'tanstack-start',
        other: 'tanstack-start',
      });

      const forced = yield* makePlan(makeMemoryRepo(disk), effectUi, lock, {
        apps,
        force: ['**'],
      });

      const done = yield* nextLock(lock, forced, '0.0.0');
      assert.deepStrictEqual(done.apps, apps);
      assert.notProperty(done.files, 'apps/site/main.txt');
    }),
  );

  it.effect(
    'an older lock without kinds sees no change, then records them',
    () =>
      Effect.gen(function* () {
        const { apps: _, ...old } = yield* tanstackStartLock;

        const plan = yield* makePlan(makeMemoryRepo(disk), effectUi, old, {
          apps,
        });

        assert.deepStrictEqual(plan.kindChanges, []);
        assert.deepStrictEqual(plan.removed, []);
        assert.strictEqual(actionOf(plan, 'apps/site/styles.txt'), 'skip');
        const next = yield* nextLock(old, plan, '0.0.0');
        assert.deepStrictEqual(next.apps, apps);
      }),
  );
});

describe('prune', () => {
  it.effect(
    'deletes an untouched file sync stopped writing there, keeps an edited one',
    () =>
      Effect.gen(function* () {
        const lock = yield* lockOf([
          [file('.claude/skills/kept/SKILL.md', 'kept\n'), 'kept\n'],
          [file('.claude/skills/gone/SKILL.md', 'gone\n'), 'gone\n'],
          [file('.claude/skills/edited/SKILL.md', 'edited\n'), 'edited\n'],
          [file('elsewhere.txt', 'x\n'), 'x\n'],
        ]);

        const repo = makeMemoryRepo({
          '.claude/skills/kept/SKILL.md': 'kept\n',
          '.claude/skills/gone/SKILL.md': 'gone\n',
          '.claude/skills/edited/SKILL.md': 'edited by hand\n',
          'elsewhere.txt': 'x\n',
        });

        const plan = yield* makePlan(
          repo,
          [file('.claude/skills/kept/SKILL.md', 'kept\n')],
          lock,
          { prune: ['.claude/skills/**'] },
        );

        assert.deepStrictEqual(plan.removed, ['.claude/skills/gone/SKILL.md']);
        assert.deepStrictEqual(plan.orphans, [
          '.claude/skills/edited/SKILL.md',
          'elsewhere.txt',
        ]);
      }),
  );
});
