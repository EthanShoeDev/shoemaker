import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  pipe,
  Predicate,
  Record,
  type Schema,
  String,
} from 'effect';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { isFixTask } from '../../../src/doctor/tooling.ts';
import { parseJsonObject } from '../../../src/engine/json.ts';
import type { GeneratedFile } from '../../../src/engine/types.ts';
import { parseRef } from '../../../src/generators/task-runner/refs.ts';
import {
  packageCommands,
  TS_INPUTS,
} from '../../../src/generators/task-runner/tasks.ts';
import { jsonOf, printed, record, stringOf } from '../files.ts';
import { preset, render } from '../root/fixtures.ts';

const strings = (value: Schema.Json | undefined) =>
  Array.isArray(value) ? Array.filter(value, Predicate.isString) : [];

// Each file's printed text parses back to the value it was printed from.
const assertParses = (files: ReadonlyArray<GeneratedFile>) =>
  Effect.forEach(
    files,
    Effect.fnUntraced(function* (file) {
      const text = yield* printed(file);
      const parsed: unknown = parseJsonObject(text);
      assert.deepStrictEqual(parsed, jsonOf(file), file.path);
    }),
    { concurrency: 1, discard: true },
  );

const withRunner = (
  config: ShoemakerConfig,
  taskRunner: ShoemakerConfig['taskRunner'],
): ShoemakerConfig => ({ ...config, taskRunner });

const workspaceScripts = (files: ReadonlyArray<GeneratedFile>) =>
  pipe(
    files,
    Array.filter((f) =>
      /^(?:apps|packages)\/[^/]+\/package\.json$/u.test(f.path),
    ),
    Array.map((f) => [f.path, record(record(jsonOf(f)).scripts)] as const),
  );

const configs = [
  ['minimal', preset('minimal')],
  ['web', preset('web')],
  ['full', preset('full')],
] as const;

describe.each(configs)('turbo.jsonc (%s preset)', (_name, base) => {
  const { files, byPath, file, json } = render(withRunner(base, 'turbo'));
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

  it.effect('parses and has the shared settings', () =>
    Effect.gen(function* () {
      yield* assertParses(
        Array.filter(files, (f) => String.endsWith('turbo.jsonc')(f.path)),
      );
      const turbo = json('turbo.jsonc');
      assert.strictEqual(turbo.ui, 'tui');
      // turbo passes NIX_* through by default; runtime vars (including
      // Alchemy/Infisical profile discovery) pass through without keying cache.
      const passThrough = strings(turbo.globalPassThroughEnv);
      assert.notInclude(passThrough, 'NIX_*');
      assert.includeMembers(passThrough, [
        'TMPDIR',
        'HOME',
        'USER',
        'ALCHEMY_*',
        'INFISICAL_*',
      ]);
      assert.isUndefined(turbo.globalEnv);
      const printedTurbo = yield* printed(file('turbo.jsonc'));
      assert.include(printedTurbo, '// Task-inheritance pattern:');
      assert.isFalse(byPath.has('nx.json'));
    }),
  );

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

  it('keys the root typecheck and lint on every TypeScript file', () => {
    for (const task of ['//#typecheck', '//#oxlint:check', '//#oxlint:fix']) {
      const inputs = strings(record(tasks[task]).inputs);

      for (const input of [...TS_INPUTS, 'tsconfig.json'])
        assert.include(inputs, input, task);
      assert.isFalse(Array.some(inputs, String.startsWith('!')), task);
    }
  });

  it('defines shared leaf commands once, run through bun', () => {
    const turbo = json('turbo.jsonc');
    assert.deepInclude(record(turbo.futureFlags), {
      experimentalTaskCommand: true,
      affectedUsingTaskInputs: true,
    });
    assert.strictEqual(
      record(turbo.futureFlags).githubActionsRemoteBaseRefFallback,
      base.ci === 'github' ? true : undefined,
    );

    for (const [name, argv] of Record.toEntries(packageCommands)) {
      assert.deepStrictEqual(
        strings(record(tasks[name]).command),
        ['bun', 'run', ...argv],
        name,
      );
    }

    // A package script would override the command; only real overrides
    // (Expo's `clean`) remain.
    for (const [path, scripts] of workspaceScripts(files)) {
      for (const [name, argv] of Record.toEntries(packageCommands)) {
        assert.notStrictEqual(scripts[name], Array.join(argv, ' '), path);
      }
    }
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

  it('extends the root config from package overrides', () => {
    for (const override of overrides.values()) {
      assert.deepStrictEqual(override.extends, ['//']);
    }
  });
});

describe.each(configs)('nx.json (%s preset)', (_name, base) => {
  const config = withRunner(base, 'nx');
  const { files, byPath, file, json } = render(config);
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

  it.effect('parses and is shaped like nx 24 config', () =>
    Effect.gen(function* () {
      yield* assertParses([file('nx.json'), ...projectFiles]);
      assert.strictEqual(
        nx.$schema,
        './node_modules/nx/schemas/nx-schema.json',
      );
      assert.isTrue(Array.isArray(record(nx.namedInputs).default));
      assert.isFalse('transit' in defaults);
      assert.isFalse(byPath.has('turbo.jsonc'));
    }),
  );

  it('keys the root typecheck on every TypeScript file', () => {
    const root = projects.get(config.name);
    const inputs = strings(record(root?.typecheck).inputs);

    for (const input of TS_INPUTS)
      assert.include(inputs, `{workspaceRoot}/${input}`);
    assert.include(
      strings(record(root?.['ts-coverage:check']).inputs),
      '{workspaceRoot}/**/tsconfig.json',
    );
  });

  it('gives every workspace and the root a project.json', () => {
    const manifests = pipe(
      files,
      Array.filter((f) =>
        /^(?:apps|packages)\/[^/]+\/package\.json$/u.test(f.path),
      ),
      Array.map((f) =>
        String.replace(/package\.json$/u, 'project.json')(f.path),
      ),
    );

    for (const path of manifests) assert.isTrue(byPath.has(path), path);
    assert.isTrue(projects.has(config.name));
  });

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

  it.effect('keeps shared leaf commands as package scripts', () =>
    Effect.gen(function* () {
      const printedNx = yield* printed(file('nx.json'));
      assert.notInclude(printedNx, '"command"');

      for (const [path, scripts] of workspaceScripts(files)) {
        // The CSS-only theme package opts out of them.
        if (path === 'packages/theme/package.json') {
          assert.deepStrictEqual(Record.keys(scripts), ['clean'], path);
          assert.notProperty(
            json('packages/theme/project.json').targets,
            'typecheck',
          );
          continue;
        }

        assert.strictEqual(scripts.typecheck, 'tsc --noEmit', path);
        assert.isDefined(scripts.test, path);
      }
    }),
  );

  it('models aggregates as nx:noop and stubs them in every project', () => {
    assert.strictEqual(record(defaults['lint:check']).executor, 'nx:noop');

    for (const [name, targets] of projects) {
      if (name !== config.name) assert.isTrue('lint:check' in targets, name);
    }
  });
});
