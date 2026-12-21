import { Array, Record, String } from 'effect';

import type { GeneratedFile, Renderer } from '../../engine/types.ts';
import { workspaces } from '../root/workspaces.ts';
import { hasExpoProject, ownedJsonc } from '../shared.ts';
import { commented, type Jsonc } from './jsonc.ts';
import type { TaskDef } from './model.ts';
import { mergeTasks, taskKey } from './refs.ts';

// The schema turbo ships matches the installed version and needs no network,
// so VS Code never asks to trust a remote schema host.
const schemaFrom = (dir: string) =>
  `${dir === '.' ? './' : String.repeat(String.split(dir, '/').length)('../')}node_modules/turbo/schema.json`;

const HEADER = `Task-inheritance pattern:
  "^task"        -> run \`task\` in all DEPENDENCY packages first
  "task"         -> run \`task\` in the SAME package first
  "//#task"      -> a root-only task (defined in root package.json)
  "pkg#task"     -> \`task\` in one named package
Leaf commands every package shares are task \`command\`s (argv, no shell),
defined here once instead of copied into each package.json. A package script
of the same name overrides one; \`"command": null\` in a package's turbo.jsonc
opts the package out. Other leaf commands are package scripts. Aggregates
(\`lint\`, \`lint:check\`) have neither: they only fan out through \`dependsOn\`,
so turbo is never called from a script.
A package turbo.jsonc inherits each root task: scalar fields carry over, and
an array field it sets replaces the root's array.
@see https://turborepo.dev/docs/reference/package-configurations#inheritance-behavior
The root depends on no internal package: turbo hashes the source of every
internal package the root depends on into the global hash, so one such
dependency misses cache for every task in the repo.
@see https://turborepo.dev/docs/crafting-your-repository/caching#root-workspace-dependencies`;

// Turbo spawns a `command` directly, without node_modules/.bin on PATH;
// `bun run` resolves the binary the way a package script would.
// `bun` itself needs no resolving.
export const turboCommand = (argv: ReadonlyArray<string>) =>
  argv[0] === 'bun' ? argv : ['bun', 'run', ...argv];

const turboTask = (task: TaskDef): Jsonc => {
  // Cached leaf tasks only print logs on a miss; `transit` has no script.
  const quietLogs =
    task.root !== true &&
    task.name !== 'transit' &&
    task.cache !== false &&
    task.persistent !== true;

  const body: Record<string, Jsonc | undefined> = {
    command:
      task.command === undefined || task.command === null
        ? task.command
        : turboCommand(task.command),
    dependsOn: task.dependsOn,
    inputs: task.inputs,
    outputs: task.outputs,
    env: task.env,
    cache: task.cache,
    persistent: task.persistent,
    outputLogs: quietLogs ? 'new-only' : undefined,
  };

  return task.comment === undefined ? body : commented(task.comment, body);
};

const tasksObject = (
  tasks: ReadonlyArray<TaskDef>,
  key: (task: TaskDef) => string,
) =>
  Record.fromEntries(
    Array.map(tasks, (task) => [key(task), turboTask(task)] as const),
  );

export const turboRenderer: Renderer = (ctx, aggregate) => {
  if (ctx.config.taskRunner !== 'turbo') return [];
  const tasks = mergeTasks(aggregate.tasks);
  const shared = Array.filter(tasks, (task) => task.package === undefined);

  const ordered = [
    ...Array.filter(shared, (task) => task.root !== true),
    ...Array.filter(shared, (task) => task.root === true),
  ];

  const declaredEnv = Array.map(aggregate.env, (v) => v.key);

  const commands = Array.some(
    tasks,
    (task) => task.command !== undefined && task.command !== null,
  );

  const github = ctx.config.ci === 'github';

  const root = ownedJsonc('turbo.jsonc', {
    $schema: schemaFrom('.'),
    ui: 'tui',
    futureFlags: {
      experimentalTaskCommand: commands
        ? commented(
            'Task `command` is experimental; it lets every package share one\ndefinition of a leaf command instead of a copied script.',
            true,
          )
        : undefined,
      affectedUsingTaskInputs: commented(
        '`--affected` selects only the tasks whose `inputs` match the diff,\nnot every task in a changed package.',
        true,
      ),
      githubActionsRemoteBaseRefFallback: github
        ? commented(
            'actions/checkout leaves the PR base only as `origin/<base>`; without\nthis `--affected` cannot resolve it and runs every task.',
            true,
          )
        : undefined,
    },
    cacheMaxSize: commented(
      'Bounds the local cache, which CI also restores between runs.',
      '2GB',
    ),
    globalPassThroughEnv: commented(
      "Runtime vars (ports, Alchemy/Infisical login and profile discovery, secrets)\nreach tasks without keying the cache. Vite's build-time VITE_* vars are\nhashed by turbo's framework inference. NIX_* passes through by default.",
      Array.dedupe([
        'TMPDIR',
        'HOME',
        'USER',
        'ALCHEMY_*',
        'INFISICAL_*',
        ...declaredEnv,
      ]),
    ),
    globalDependencies: [
      ...(hasExpoProject(ctx.config) ? ['bunfig.toml'] : []),
      'patches/**',
    ],
    tasks: commented(HEADER, tasksObject(ordered, taskKey)),
  });

  const dirs = new Map(
    Array.map(workspaces(ctx), (w) => [w.name, w.dir] as const),
  );

  const byPackage = Map.groupBy(
    Array.filter(tasks, (task) => task.package !== undefined),
    (task) => task.package ?? '',
  );

  const overrides: Array<GeneratedFile> = [];

  for (const [pkg, pkgTasks] of byPackage) {
    const dir = dirs.get(pkg);

    if (dir === undefined) {
      throw new Error(`Task override for unknown workspace package ${pkg}`);
    }

    overrides.push(
      ownedJsonc(`${dir}/turbo.jsonc`, {
        $schema: schemaFrom(dir),
        extends: ['//'],
        tasks: tasksObject(pkgTasks, (task) => task.name),
      }),
    );
  }

  return [root, ...overrides];
};
