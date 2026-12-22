import { assert, describe, it } from '@effect/vitest';
import { Array, pipe, Predicate, Record, type Schema, String } from 'effect';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { isFixTask } from '../../../src/doctor/tooling.ts';
import { parseRef } from '../../../src/generators/task-runner/refs.ts';
import { jsonOf, record, stringOf } from '../files.ts';
import { preset, render } from '../root/fixtures.ts';

const strings = (value: Schema.Json | undefined) =>
  Array.isArray(value) ? Array.filter(value, Predicate.isString) : [];

const withRunner = (
  config: ShoemakerConfig,
  taskRunner: ShoemakerConfig['taskRunner'],
): ShoemakerConfig => ({ ...config, taskRunner });

const configs = [
  ['minimal', preset('minimal')],
  ['web', preset('web')],
  ['full', preset('full')],
] as const;

describe.each(configs)('turbo.jsonc (%s preset)', (_name, base) => {
  const { files, json } = render(withRunner(base, 'turbo'));
  const tasks = record(json('turbo.jsonc').tasks);

  const overrides = new Map(
    pipe(
      files,
      Array.filter(
        (f) =>
          f.path !== 'turbo.jsonc' && String.endsWith('/turbo.jsonc')(f.path),
      ),
      Array.map((f) => {
        const dir = String.replace(/\/turbo\.jsonc$/u, '')(f.path);
        const name = json(`${dir}/package.json`).name;

        return [stringOf(name), record(jsonOf(f))] as const;
      }),
    ),
  );

  const packageNames = pipe(
    files,
    Array.filter((f) =>
      /^(?:apps|packages)\/[^/]+\/package\.json$/u.test(f.path),
    ),
    Array.map((f) => stringOf(record(jsonOf(f)).name)),
  );

  const defined = (ref: string) => {
    const parsed = parseRef(ref);

    if (parsed.kind === 'root') return `//#${parsed.task}` in tasks;

    if (parsed.kind === 'package') {
      return (
        parsed.task in tasks ||
        parsed.task in record(overrides.get(parsed.pkg)?.tasks)
      );
    }

    return parsed.task in tasks;
  };

  it('only references defined tasks', () => {
    const all = [
      ...Record.values(tasks),
      ...Array.flatMap([...overrides.values()], (o) =>
        Record.values(record(o.tasks)),
      ),
    ];

    const dangling = pipe(
      all,
      Array.flatMap((task) => strings(record(task).dependsOn)),
      Array.filter((ref) => !defined(ref)),
    );

    assert.deepStrictEqual(dangling, []);
  });

  it('fans lint:check out to the root checkers', () => {
    assert.include(
      strings(record(tasks['lint:check']).dependsOn),
      '//#lint:check:root',
    );
    const rootChecks = strings(record(tasks['//#lint:check:root']).dependsOn);

    for (const check of [
      '//#oxfmt:check',
      '//#knip:check',
      '//#catalog:check',
      '//#ts-coverage:check',
    ]) {
      assert.include(rootChecks, check);
    }

    assert.deepStrictEqual(
      Array.every(
        strings(record(tasks['//#catalog:check']).inputs),
        String.endsWith('package.json'),
      ),
      true,
    );
  });

  it('never caches a fixer and runs fixers of the same files in order', () => {
    const fixers = Array.filter(Record.keys(tasks), isFixTask);

    for (const key of fixers) {
      assert.strictEqual(record(tasks[key]).cache, false, key);
    }

    const oxfmt = strings(record(tasks['//#oxfmt:fix']).dependsOn);
    assert.include(oxfmt, '//#oxlint:fix');
    assert.include(oxfmt, '//#catalog:fix');

    for (const pkg of packageNames) {
      // The CSS-only theme package has no oxlint:fix.
      if (String.endsWith('/theme')(pkg)) {
        assert.notInclude(oxfmt, `${pkg}#oxlint:fix`);
        const theme = record(record(overrides.get(pkg)).tasks);
        assert.isNull(record(theme['oxlint:fix']).command);
      } else {
        assert.include(oxfmt, `${pkg}#oxlint:fix`);
      }
    }

    assert.deepStrictEqual(
      strings(record(tasks['//#knip:fix:danger']).dependsOn),
      ['//#oxfmt:fix'],
    );
  });
});

describe.each(configs)('nx.json (%s preset)', (_name, base) => {
  const config = withRunner(base, 'nx');
  const { files, json } = render(config);
  const nx = json('nx.json');
  const defaults = record(nx.targetDefaults);

  const projectFiles = Array.filter(files, (f) =>
    String.endsWith('project.json')(f.path),
  );

  const projects = new Map(
    Array.map(projectFiles, (f) => {
      const project = record(jsonOf(f));

      return [stringOf(project.name), record(project.targets)] as const;
    }),
  );

  const scriptsOf = new Map(
    pipe(
      files,
      Array.filter((f) =>
        /^(?:apps|packages)\/[^/]+\/package\.json$/u.test(f.path),
      ),
      Array.map((f) => {
        const manifest = record(jsonOf(f));

        return [stringOf(manifest.name), record(manifest.scripts)] as const;
      }),
    ),
  );

  it('only depends on targets that exist', () => {
    const rootScripts = record(json('package.json').scripts);
    const rootTargets = projects.get(config.name) ?? {};

    const check = (target: Schema.Json | undefined, inRoot: boolean) => {
      const dependsOn = record(target).dependsOn;

      const deps = Array.isArray<Schema.Json | undefined>(dependsOn)
        ? dependsOn
        : [];

      for (const dep of deps) {
        if (Predicate.isString(dep)) {
          assert.isTrue(
            inRoot ? dep in rootTargets : dep in defaults,
            `self dependency ${dep}`,
          );
          continue;
        }

        const entry = record(dep);
        const name = stringOf(entry.target);

        if (entry.dependencies === true) {
          assert.isTrue(name in defaults, `^${name}`);
        } else {
          // nx infers a target from every package.json script too.
          for (const project of strings(entry.projects)) {
            const targets = projects.get(project);
            assert.isDefined(targets, project);
            assert.isTrue(
              name in (targets ?? {}) || name in (scriptsOf.get(project) ?? {}),
              `${project}:${name}`,
            );
          }
        }
      }
    };

    for (const target of Record.values(defaults)) check(target, false);

    for (const [name, target] of Record.toEntries(rootTargets)) {
      check(target, true);
      const entry = record(target);

      if (entry.executor === 'nx:run-script') {
        assert.isTrue(name in rootScripts, `root script ${name}`);
      } else {
        assert.strictEqual(entry.executor, 'nx:noop', name);
      }
    }
  });
});
