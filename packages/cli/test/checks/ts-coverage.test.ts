import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Schema,
} from 'effect';

import { coverage, tsCoverageCheck } from '../../src/checks/ts-coverage.ts';
import { doctorChecks } from '../../src/doctor/index.ts';
import { JsonText } from '../../src/engine/json.ts';
import { makeRepo } from '../../src/engine/repo-live.ts';
import { packageTsconfig } from '../../src/generators/shared.ts';
import { git, scratch, withBun, writeText } from '../commands/helpers.ts';
import { jsonOf, record } from '../generators/files.ts';

const SOURCE = 'export const value = 1;\n';

// A generated package tsconfig, minus the shared base it extends (not
// installed in the fixture). Its include and exclude are what is tested.
const packageConfig = Record.remove(
  record(jsonOf(packageTsconfig('apps/web'))),
  'extends',
);

const compilerOptions = { noEmit: true, types: [], skipLibCheck: true };

// A git repo with this checkout's node_modules linked in, so the check's
// `bun x --no-install tsc` finds the pinned compiler.
const fixture = (files: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* scratch();

    for (const [file, content] of Record.toEntries(files))
      yield* writeText(dir, file, content);
    yield* fs.symlink(
      path.resolve(import.meta.dirname, '../../../../node_modules'),
      path.join(dir, 'node_modules'),
    );
    yield* git(dir, 'init', '-q');

    return yield* makeRepo(dir);
  });

const tsconfigs = (pkg: Schema.Json) =>
  Effect.all(
    {
      'tsconfig.json': Schema.encodeUnknownEffect(JsonText)({
        compilerOptions,
        include: ['**/*'],
        exclude: ['apps'],
      }),
      'apps/web/tsconfig.json': Schema.encodeUnknownEffect(JsonText)(pkg),
    },
    { concurrency: 1 },
  );

describe('ts-coverage', () => {
  it.effect(
    'covers every folder, at the root and in a package, but not build output',
    () =>
      withBun(
        Effect.gen(function* () {
          const configs = yield* tsconfigs({
            ...packageConfig,
            compilerOptions,
          });

          const repo = yield* fixture({
            ...configs,
            '.gitignore': 'node_modules\nignored/\n',
            'a.ts': SOURCE,
            'infra/github.run.ts': SOURCE,
            'apps/web/src/index.ts': SOURCE,
            'apps/web/e2e/home.ts': SOURCE,
            'apps/web/dist/index.d.ts': SOURCE,
            'ignored/tool.ts': SOURCE,
          });

          const { failed, covered, uncovered } = yield* coverage(repo);
          assert.deepStrictEqual(failed, []);
          assert.deepStrictEqual(uncovered, []);
          assert.isTrue(covered.has('infra/github.run.ts'));
          assert.isTrue(covered.has('apps/web/e2e/home.ts'));
          assert.isFalse(covered.has('apps/web/dist/index.d.ts'));
          const result = yield* tsCoverageCheck.run(repo, { fix: false });
          assert.isTrue(result.ok, result.report);
        }),
      ),
  );

  it.effect('names each file no tsconfig includes', () =>
    withBun(
      Effect.gen(function* () {
        const configs = yield* tsconfigs({
          compilerOptions,
          include: ['src/**/*'],
        });

        const repo = yield* fixture({
          ...configs,
          '.gitignore': 'node_modules\n',
          'apps/web/src/index.ts': SOURCE,
          'apps/web/e2e/home.ts': SOURCE,
        });

        const { failed } = yield* coverage(repo);
        assert.deepStrictEqual(failed, []);
        const result = yield* tsCoverageCheck.run(repo, { fix: false });
        assert.isFalse(result.ok);
        assert.include(
          result.report,
          'apps/web/e2e/home.ts (expected in apps/web/tsconfig.json)',
        );
        assert.notInclude(result.report, 'apps/web/src/index.ts');
      }),
    ),
  );

  it.effect('doctor flags the same files', () =>
    withBun(
      Effect.gen(function* () {
        const check = Option.getOrThrow(
          Array.findFirst(doctorChecks, (c) => c.id === 'ts-coverage'),
        );

        const configs = yield* tsconfigs({
          compilerOptions,
          include: ['src/**/*'],
        });

        const repo = yield* fixture({
          ...configs,
          '.gitignore': 'node_modules\n',
          'apps/web/src/index.ts': SOURCE,
          'apps/web/e2e/home.ts': SOURCE,
        });

        const findings = yield* check.run(repo);
        assert.deepStrictEqual(
          Array.map(
            Array.filter(findings, (f) => !f.ok),
            (f) => f.path,
          ),
          ['apps/web/e2e/home.ts'],
        );
      }),
    ),
  );
});
