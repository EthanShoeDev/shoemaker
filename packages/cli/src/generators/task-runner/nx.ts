import { Array, pipe, Record, String } from 'effect';

import type { GeneratedFile, Renderer } from '../../engine/types.ts';
import { workspaces } from '../root/workspaces.ts';
import { ownedJsonc } from '../shared.ts';
import type { Jsonc } from './jsonc.ts';
import type { TaskDef } from './model.ts';
import { isAggregate, mergeTasks, parseRef } from './refs.ts';

// Translates the turbo-syntax TaskDef graph to nx:
// - `^x` -> `{ dependencies: true, target: x }`, `//#x` -> the root project.
// - Aggregates become `nx:noop` targets whose `dependsOn` is the fan-out.
// - `transit` exists only to pull dependency hashes into turbo; nx gets the
//   same effect from the `^default` input, so the target is dropped.
// - nx targetDefaults never create a target, so every project gets
//   project.json stubs for the aggregates, filled in from targetDefaults.

type NxDependsOn =
  | string
  | { readonly target: string; readonly dependencies: true }
  | { readonly target: string; readonly projects: ReadonlyArray<string> };

const TRANSIT = 'transit';

const mapDependsOn = (
  refs: ReadonlyArray<string>,
  rootProject: string,
  inRoot: boolean,
) =>
  Array.flatMap(refs, (ref): ReadonlyArray<NxDependsOn> => {
    const parsed = parseRef(ref);

    if (parsed.task === TRANSIT) return [];

    if (parsed.kind === 'dependencies') {
      return [{ dependencies: true, target: parsed.task }];
    }

    if (parsed.kind === 'self') return [parsed.task];

    if (parsed.kind === 'package') {
      return [{ projects: [parsed.pkg], target: parsed.task }];
    }

    return inRoot
      ? [parsed.task]
      : [{ projects: [rootProject], target: parsed.task }];
  });

const mapInput = (input: string, inRoot: boolean) => {
  const base = inRoot ? '{workspaceRoot}' : '{projectRoot}';
  const negated = String.startsWith('!')(input);
  const path = negated ? String.slice(1)(input) : input;

  if (path === '$TURBO_DEFAULT$')
    return inRoot ? '{workspaceRoot}/**/*' : 'default';

  const mapped = String.startsWith('$TURBO_ROOT$/')(path)
    ? `{workspaceRoot}/${String.slice('$TURBO_ROOT$/'.length)(path)}`
    : `${base}/${path}`;

  return negated ? `!${mapped}` : mapped;
};

const nxTarget = (task: TaskDef, rootProject: string) => {
  const inRoot = task.root === true;
  const readsDependencies = (task.dependsOn ?? []).includes(`^${TRANSIT}`);
  const dependsOn = mapDependsOn(task.dependsOn ?? [], rootProject, inRoot);

  // Root tasks are whole-repo checkers, so their default input is every file,
  // not just the files no package owns.
  const declared =
    task.inputs === undefined
      ? inRoot
        ? ['{workspaceRoot}/**/*']
        : undefined
      : Array.map(task.inputs, (input) => mapInput(input, inRoot));

  const inputs = [
    ...(declared ?? (readsDependencies ? ['default'] : [])),
    ...(readsDependencies ? ['^default'] : []),
    ...Array.map(task.env ?? [], (env) => ({ env })),
  ];

  const aggregate = isAggregate(task);
  const cache = !aggregate && task.cache !== false && task.persistent !== true;

  const target: Record<string, Jsonc> = {};

  if (aggregate) target.executor = 'nx:noop';

  if (inRoot && !aggregate) {
    target.executor = 'nx:run-script';
    target.options = { script: task.name };
  }

  if (dependsOn.length > 0) target.dependsOn = dependsOn;

  if (inputs.length > 0 && !aggregate) target.inputs = inputs;

  if (task.outputs !== undefined) {
    target.outputs = Array.map(
      task.outputs,
      (output) => `{projectRoot}/${String.replace(/\/\*\*$/u, '')(output)}`,
    );
  }

  if (!aggregate) target.cache = cache;

  if (task.persistent === true) target.continuous = true;

  return target;
};

const targets = (
  tasks: ReadonlyArray<TaskDef>,
  rootProject: string,
): Record<string, Jsonc> =>
  pipe(
    tasks,
    Array.filter((task) => task.name !== TRANSIT),
    Array.map((task) => [task.name, nxTarget(task, rootProject)] as const),
    Record.fromEntries,
  );

export const nxRenderer: Renderer = (ctx, aggregate) => {
  if (ctx.config.taskRunner !== 'nx') return [];
  const rootProject = ctx.config.name;
  const tasks = mergeTasks(aggregate.tasks);

  const shared = Array.filter(
    tasks,
    (task) => task.package === undefined && task.root !== true,
  );

  const rootTasks = Array.filter(tasks, (task) => task.root === true);

  const aggregates = pipe(
    shared,
    Array.filter(isAggregate),
    Array.map((task) => task.name),
  );

  const nxJson = ownedJsonc('nx.json', {
    $schema: './node_modules/nx/schemas/nx-schema.json',
    neverConnectToCloud: true,
    analytics: false,
    namedInputs: {
      default: ['{projectRoot}/**/*', 'sharedGlobals'],
      sharedGlobals: [
        '{workspaceRoot}/bunfig.toml',
        '{workspaceRoot}/patches/**/*',
      ],
      production: [
        'default',
        '!{projectRoot}/**/*.md',
        '!{projectRoot}/test/**/*',
        '!{projectRoot}/**/*.test.ts',
      ],
    },
    targetDefaults: targets(shared, rootProject),
  });

  const rootJson = ownedJsonc('project.json', {
    $schema: './node_modules/nx/schemas/project-schema.json',
    name: rootProject,
    targets: targets(rootTasks, rootProject),
  });

  const byPackage = Map.groupBy(
    Array.filter(tasks, (task) => task.package !== undefined),
    (task) => task.package ?? '',
  );

  const known = workspaces(ctx);

  for (const pkg of byPackage.keys()) {
    if (!Array.some(known, (w) => w.name === pkg)) {
      throw new Error(`Task override for unknown workspace package ${pkg}`);
    }
  }

  const projects: ReadonlyArray<GeneratedFile> = Array.map(known, (workspace) =>
    ownedJsonc(`${workspace.dir}/project.json`, {
      $schema: '../../node_modules/nx/schemas/project-schema.json',
      name: workspace.name,
      targets: {
        ...Record.fromEntries(
          Array.map(aggregates, (name) => [name, {}] as const),
        ),
        // An opted-out task has no script, so nx has no target to run.
        ...targets(
          Array.filter(
            byPackage.get(workspace.name) ?? [],
            (task) => task.command !== null,
          ),
          rootProject,
        ),
      },
    }),
  );

  return [nxJson, rootJson, ...projects];
};
