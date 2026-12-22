import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, Record, String } from 'effect';
import { Digest } from 'effect/crypto';

import { defaultConfig } from '../../../src/config/schema.ts';
import {
  agentSkills,
  kitSkillHashes,
} from '../../../src/generators/skills/skills.gen.ts';
import { render } from './fixtures.ts';

const config = defaultConfig('sample');

const skillPaths = (files: ReadonlyArray<{ readonly path: string }>) =>
  Array.filter(
    Array.map(files, (file) => file.path),
    (path) => /^\.(?:agents|claude)\/skills\/(?!\.?openspec)/u.test(path),
  );

const has = (paths: ReadonlyArray<string>, path: string) =>
  paths.includes(path);

describe('agent skills', () => {
  it("writes Kit's skills into both folders, simplify only for .agents", () => {
    const { files, file, text } = render(config);
    const paths = skillPaths(files);

    assert.isTrue(has(paths, '.claude/skills/effect/SKILL.md'));
    assert.isTrue(has(paths, '.agents/skills/effect/CONFIG.md'));
    assert.isTrue(has(paths, '.agents/skills/simplify/SKILL.md'));
    assert.isFalse(has(paths, '.claude/skills/simplify/SKILL.md'));
    assert.isFalse(has(paths, '.claude/skills/swarm/SKILL.md'));
    assert.strictEqual(
      file('.claude/skills/effect/SKILL.md').strategy,
      'owned',
    );

    assert.strictEqual(
      text('.claude/skills/effect/SKILL.md'),
      Array.join(agentSkills.effect?.['SKILL.md'] ?? [], '\n'),
    );
  });

  it('writes board only where shoemaker-board is installed', () => {
    const without = skillPaths(render(config).files);
    assert.isFalse(has(without, '.claude/skills/board/SKILL.md'));

    const withBoard = skillPaths(render(config, ['shoemaker-board']).files);
    assert.isTrue(has(withBoard, '.claude/skills/board/SKILL.md'));
    assert.isTrue(has(withBoard, '.agents/skills/board/SKILL.md'));
  });

  it('writes wiki only where shoemaker-wiki is installed', () => {
    const without = skillPaths(render(config).files);
    assert.isFalse(has(without, '.claude/skills/wiki/SKILL.md'));

    const withWiki = skillPaths(render(config, ['shoemaker-wiki']).files);
    assert.isTrue(has(withWiki, '.claude/skills/wiki/SKILL.md'));
    assert.isTrue(has(withWiki, '.agents/skills/wiki/SKILL.md'));

    // The wiki key adds the dependency, so the first sync writes the skill.
    const configured = skillPaths(
      render({ ...config, wiki: { hosting: 'local' } }).files,
    );

    assert.isTrue(has(configured, '.claude/skills/wiki/SKILL.md'));
  });

  it('writes secrets only with Infisical, and general advice only when asked', () => {
    const infisical = skillPaths(
      render({ ...config, secrets: 'infisical' }).files,
    );

    assert.isTrue(has(infisical, '.claude/skills/secrets/SKILL.md'));

    const none = skillPaths(render({ ...config, secrets: 'none' }).files);
    assert.isFalse(has(none, '.claude/skills/secrets/SKILL.md'));
    assert.isFalse(has(none, '.claude/skills/api-design/SKILL.md'));

    const asked = skillPaths(
      render({ ...config, skills: { 'api-design': true } }).files,
    );

    assert.isTrue(has(asked, '.claude/skills/api-design/SKILL.md'));
  });

  it('`skills` turns one off and another on', () => {
    const paths = skillPaths(
      render({ ...config, skills: { 'catch-up': false, board: true } }).files,
    );

    assert.isFalse(has(paths, '.claude/skills/catch-up/SKILL.md'));
    assert.isTrue(has(paths, '.claude/skills/board/SKILL.md'));
  });

  it.effect("each of Kit's files is the text his index hashed", () =>
    Effect.gen(function* () {
      const digest = yield* Digest.Digest;

      yield* Effect.forEach(
        Record.toEntries(kitSkillHashes),
        Effect.fnUntraced(function* ([key, expected]) {
          const [skill, ...rest] = String.split(key, '/');
          const lines = agentSkills[skill]?.[Array.join(rest, '/')] ?? [];

          const actual = yield* digest.digestHex(
            Digest.sha256,
            new TextEncoder().encode(Array.join(lines, '\n')),
          );

          assert.strictEqual(actual, expected, key);
        }),
        { concurrency: 1, discard: true },
      );
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect.each([
    ['alchemy', 'secrets'],
    ['board', 'board'],
    ['wiki', 'wiki'],
  ] as const)(
    "%s's vendored %s skill matches its package's",
    ([folder, name]) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        const source = yield* fs.readFileString(
          path.resolve(
            import.meta.dirname,
            `../../../../${folder}/skills/${name}/SKILL.md`,
          ),
        );

        assert.strictEqual(
          Array.join(agentSkills[name]?.['SKILL.md'] ?? [], '\n'),
          source,
          'run `bun run update:agent-skills`',
        );
      }).pipe(Effect.provide(BunServices.layer)),
  );
});
