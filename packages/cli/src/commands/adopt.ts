import { Array, Console, Effect } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { inferConfig } from '../adopt/infer.ts';
import { CONFIG_PATH, configExists } from '../config/load.ts';
import { renderConfigFile } from '../config/render.ts';
import { ignoredSources } from '../doctor/ignored-sources.ts';
import { writeFile } from '../engine/apply.ts';
import { makeRepo } from '../engine/repo-live.ts';
import { fail, resolveRoot, style } from './shared.ts';
import { runSync } from './sync.ts';

export const runAdopt = Effect.fnUntraced(function* (input: {
  readonly directory: string;
  readonly force: boolean;
}) {
  const s = yield* style;
  const root = yield* resolveRoot(input.directory);

  if ((yield* configExists(root)) && !input.force) {
    return yield* fail(
      `${root} already has ${CONFIG_PATH}. Run \`shoemaker sync\`, or pass --force to re-infer it.`,
    );
  }

  const repo = yield* makeRepo(root);
  const config = yield* inferConfig(repo);
  const configText = yield* renderConfigFile(config);
  yield* writeFile(root, CONFIG_PATH, configText);
  yield* Console.log(
    `${s.green('Wrote')} ${CONFIG_PATH} (inferred). Review it, then sync.\n\n${s.bold('What sync would change:')}`,
  );
  // Untracked files are expected here, so the dry run's conflict exit is not
  // adopt's failure.
  yield* runSync({
    root,
    config,
    dryRun: true,
    force: [],
    allowDirty: true,
  }).pipe(
    Effect.catchTag(
      'shoemaker/commands/shared/CommandFailed',
      () => Effect.void,
    ),
  );
  // Ignored clones outside .external/ break the root typecheck and lint
  // here, and only here, once the generated configs land.
  const sources = yield* ignoredSources.run(repo);
  const ignored = Array.filter(sources, (f) => !f.ok);

  yield* Effect.forEach(
    ignored,
    (finding) =>
      Console.log(
        `\n${s.yellow('!')} ${finding.message}\n  ${s.dim('fix:')} ${finding.fix ?? ''}`,
      ),
    { concurrency: 1, discard: true },
  );

  yield* Console.log(
    `\nNext: edit ${CONFIG_PATH} until the plan looks right, then \`shoemaker sync --force '<glob>'\` to take generated versions of untracked files.`,
  );
});

export const adoptCommand = Command.make(
  'adopt',
  {
    directory: Argument.String('directory').pipe(
      Argument.withDescription('Existing repo to bring under shoemaker'),
      Argument.withDefault('.'),
    ),
    force: Flag.Boolean('force').pipe(
      Flag.withDescription(`Overwrite an existing ${CONFIG_PATH}`),
      Flag.withDefault(false),
    ),
  },
  runAdopt,
).pipe(
  Command.withDescription(
    'Infer shoemaker.config.ts for an existing repo and preview the sync',
  ),
);
