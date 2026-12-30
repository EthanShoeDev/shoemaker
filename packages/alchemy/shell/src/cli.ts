import * as Alchemist from 'alchemy/Alchemist';
import * as Interaction from 'alchemy/Interaction';
import * as Arr from 'effect/Array';
import * as Cause from 'effect/Cause';
import * as Argument from 'effect/cli/Argument';
import * as CliConfig from 'effect/cli/CliConfig';
import * as CliError from 'effect/cli/CliError';
import * as Command from 'effect/cli/Command';
import * as Flag from 'effect/cli/Flag';
import * as GlobalFlag from 'effect/cli/GlobalFlag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Logger from 'effect/Logger';
import * as LogLevel from 'effect/LogLevel';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as References from 'effect/References';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Stdio from 'effect/Stdio';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import { formatFinding } from '../../secrets/src/check.ts';
import { STAGE_NAME_PATTERN } from '../../stack-secrets/src/load.ts';
import {
  checkDefinitions,
  formatReport,
  rejectDuplicates,
  requireDefinitions,
  SecretDefinitionsError,
  setSecret,
  sourcedValues,
  storeTarget,
  trimTrailingNewline,
  undefinedNames,
} from './definitions.ts';
import { readPipedStdin, SecretInputError } from './input.ts';
import {
  LoadTimeoutError,
  loadStackSecrets,
  parseOnly,
  parseTimeout,
  readProcessEnv,
  selectSecrets,
} from './load.ts';
import { LoginError, loginToInfisical } from './login.ts';
import { runWithSecrets } from './run.ts';

const logLevelChoices: ReadonlyArray<readonly [string, LogLevel.LogLevel]> = [
  ['all', 'All'],
  ['trace', 'Trace'],
  ['debug', 'Debug'],
  ['info', 'Info'],
  ['warn', 'Warn'],
  ['warning', 'Warn'],
  ['error', 'Error'],
  ['fatal', 'Fatal'],
  ['none', 'None'],
];

/** Mirrors `alchemy/src/Cli/commands/flags.ts` (`devStage`). */
export const stageFlag = Flag.String('stage').pipe(
  Flag.withSchema(Schema.String.check(Schema.isPattern(STAGE_NAME_PATTERN))),
  Flag.withDescription(
    `Stage to use for dev. Defaults to $ALCHEMY_STAGE or dev_\${USER}`,
  ),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** Mirrors `alchemy/src/Cli/commands/flags.ts` (`profile`). */
export const profileFlag = Flag.String('profile').pipe(
  Flag.withDescription(
    "Auth profile to use. Defaults to $ALCHEMY_PROFILE or 'default'.",
  ),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** Mirrors `alchemy/src/Cli/commands/flags.ts` (`optionalConfig`), letting `resolveStackEntrypoint` format missing-file errors. */
export const configFlag = Flag.String('config').pipe(
  Flag.withAlias('c'),
  Flag.withDescription('Alchemy entrypoint file (default: alchemy.run.ts)'),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** Mirrors `alchemy/src/Cli/GlobalLog.ts` (`LogLevelFlag`). */
export const logLevelFlag = Flag.ChoiceWithValue(
  'log-level',
  logLevelChoices,
).pipe(
  Flag.withDescription('Lowest level printed on stderr'),
  Flag.withMetavar('<all|trace|debug|info|warn|error|fatal|none>'),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** shoemaker's own: pass only these loaded values (comma-separated) to the command. */
export const onlyFlag = Flag.String('only').pipe(
  Flag.withDescription(
    'Comma-separated names: the command gets the shell environment plus only these loaded values (no ALCHEMY_STAGE)',
  ),
  Flag.withMetavar('NAME,...'),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** shoemaker's own: give up on loading after this long, so a direnv hook can't hang a shell. */
export const timeoutFlag = Flag.String('timeout').pipe(
  Flag.withDescription(
    "Fail if loading the stage's values takes longer than this (5s, 500ms, 2m); the command's own run time doesn't count",
  ),
  Flag.withMetavar('DURATION'),
  Flag.optional,
  Flag.map(Option.getOrUndefined),
);

/** shoemaker's own: start the command without checking the stage's secret definitions. */
export const noCheckFlag = Flag.Boolean('no-check').pipe(
  Flag.withDescription(
    "Start the command without checking the stage's secret definitions first",
  ),
  Flag.withDefault(false),
);

const replaceFlag = Flag.Boolean('replace').pipe(
  Flag.withDescription('Overwrite a value the backend already holds'),
  Flag.withDefault(false),
);

const replaceLoginFlag = Flag.Boolean('replace').pipe(
  Flag.withDescription("Replace a machine identity's login in the profile"),
  Flag.withDefault(false),
);

const rawFlag = Flag.Boolean('raw').pipe(
  Flag.withDescription('Keep a trailing newline in the value'),
  Flag.withDefault(false),
);

const nameArg = Argument.String('name').pipe(
  Argument.withDescription("The secret's name, as its definition gives it"),
);

const commandArg = Argument.String('command').pipe(
  Argument.withDescription('Command and arguments to run (pass after --)'),
  Argument.atLeast(1),
);

// A field's value as logfmt writes it: quoted when it holds a space.
const fieldValue = (value: string | number | boolean) => {
  const text = `${value}`;

  return /\s/u.test(text) || text === ''
    ? `"${Str.replaceAll('"', String.raw`\"`)(text)}"`
    : text;
};

export const stderrLogger = Logger.make<unknown, void>(
  ({ fiber, logLevel, message }) => {
    // Alchemy emits structured telemetry objects (e.g. plan.phase) via Effect.logInfo;
    // keep only string messages so stderr never prints `[object Object]` or raw objects.
    const parts = Arr.filter(
      Arr.ensure(message),
      (part): part is string => Predicate.isString(part) && part.length > 0,
    );

    if (parts.length === 0) return;

    // An event's values are its annotations: `shell.secrets_loaded stage=prod count=3`.
    const fields = Arr.filterMap(
      Rec.toEntries(fiber.getRef(References.CurrentLogAnnotations)),
      ([key, value]) =>
        Predicate.isString(value) ||
        Predicate.isNumber(value) ||
        Predicate.isBoolean(value)
          ? Result.succeed(`${key}=${fieldValue(value)}`)
          : Result.failVoid,
    );

    fiber
      .getRef(Console.Console)
      .error(
        `[alchemy-shell] ${Str.toLowerCase(logLevel)}: ${Arr.join([...parts, ...fields], ' ')}`,
      );
  },
);

export interface CliHooks {
  readonly onExitCode?: ((code: number) => void) | undefined;
  readonly shellEnv?: Readonly<Record<string, string>> | undefined;
  readonly forwardSignals?: boolean | undefined;
  /** Where `set` reads the value (tests). Defaults to a hidden prompt on a terminal, else standard input. */
  readonly readValue?:
    | ((name: string) => Effect.Effect<Redacted.Redacted, SecretInputError>)
    | undefined;
  /** How `login` opens the browser and prompts (tests). Defaults to what this terminal supports. */
  readonly interaction?: Layer.Layer<Interaction.Interaction> | undefined;
}

interface LoadArgs {
  readonly stage: string | undefined;
  readonly profile: string | undefined;
  readonly config: string | undefined;
  readonly logLevel: LogLevel.LogLevel | undefined;
  readonly timeout: string | undefined;
}

/** Load the stage's values, bounded by `--timeout` when given. */
const loadWithFlags = Effect.fn('alchemyShell.loadWithFlags')(function* (
  args: LoadArgs,
  shellEnv: Readonly<Record<string, string>>,
) {
  const level = args.logLevel ?? 'Info';

  const timeout =
    args.timeout === undefined ? undefined : yield* parseTimeout(args.timeout);

  const load = loadStackSecrets({
    entrypoint: args.config ?? Alchemist.DEFAULT_ENTRYPOINT,
    stage: args.stage,
    profile: args.profile,
    shellEnv,
  }).pipe(Effect.provideService(References.MinimumLogLevel, level));

  return yield* timeout === undefined
    ? load
    : load.pipe(
        Effect.timeoutOrElse({
          duration: timeout,
          orElse: () =>
            Effect.fail(
              LoadTimeoutError.make({
                message: `Loading the stage's values took longer than --timeout ${args.timeout}`,
              }),
            ),
        }),
      );
});

const printTo = Effect.fnUntraced(function* (
  output: 'stdout' | 'stderr',
  text: string,
) {
  const stdio = yield* Stdio.Stdio;
  yield* Stream.make(text).pipe(Stream.run(stdio[output]()));
});

const shell = Command.make('alchemy-shell', {
  only: onlyFlag,
  noCheck: noCheckFlag,
  command: commandArg,
}).pipe(
  Command.withDescription(
    'Run a local command with the secrets declared by an Alchemy stack.',
  ),
  Command.withSharedFlags({
    stage: stageFlag,
    profile: profileFlag,
    config: configFlag,
    logLevel: logLevelFlag,
    timeout: timeoutFlag,
  }),
);

const runCommand = (hooks: CliHooks) =>
  shell.pipe(
    Command.withHandler(
      Effect.fn('alchemyShell.command')(function* (args) {
        const level = args.logLevel ?? 'Info';
        const [executable, ...rest] = args.command;

        if (executable === undefined) {
          hooks.onExitCode?.(1);

          return;
        }

        const shellEnv = hooks.shellEnv ?? readProcessEnv();

        const only =
          args.only === undefined ? undefined : yield* parseOnly(args.only);

        const all = yield* loadWithFlags(args, shellEnv);

        const { loaded, env } =
          only === undefined
            ? all
            : yield* selectSecrets(all, only, shellEnv).pipe(
                Effect.provideService(References.MinimumLogLevel, level),
              );

        // Prove the stage's definitions before starting anything, as the
        // command would see them: all of them, or just the --only names.
        if (!args.noCheck && all.definitions !== undefined) {
          yield* rejectDuplicates(all.definitions);

          const { failures } = yield* checkDefinitions(
            all.definitions,
            env,
            all.stage,
            only,
          );

          if (failures.length > 0) {
            yield* printTo(
              'stderr',
              `${Arr.join(Arr.map(failures, formatFinding), '\n')}\n`,
            );

            return yield* SecretDefinitionsError.make({
              message: `${failures.length} defined values for stage ${all.stage} are missing, empty or invalid, so the command did not start. Set them with \`bun run secrets:set NAME --stage ${all.stage}\`, or pass --no-check to start anyway.`,
            });
          }
        }

        const code = yield* runWithSecrets({
          command: [executable, ...rest],
          env,
          loaded,
          forwardSignals: hooks.forwardSignals,
        });

        hooks.onExitCode?.(code);
      }),
    ),
  );

/** `alchemy-shell check`: prove a stage's defined values exist, without printing any. */
const checkCommand = (hooks: CliHooks) =>
  Command.make(
    'check',
    {},
    Effect.fn('alchemyShell.check')(function* () {
      const args = yield* shell;
      const shellEnv = hooks.shellEnv ?? readProcessEnv();
      const secrets = yield* loadWithFlags(args, shellEnv);

      const collection = yield* requireDefinitions(
        secrets,
        args.config ?? Alchemist.DEFAULT_ENTRYPOINT,
      );

      const values = sourcedValues(secrets);

      const { findings, failures } = yield* checkDefinitions(
        collection,
        values,
        secrets.stage,
      );

      const extra = undefinedNames(collection, secrets.loaded);
      const target = yield* storeTarget(secrets, collection.store);
      yield* printTo(
        'stdout',
        formatReport(
          secrets.stage,
          target,
          findings,
          extra.length === 0
            ? []
            : [`Loaded but not defined: ${Arr.join(extra, ', ')}`],
        ),
      );
      hooks.onExitCode?.(failures.length === 0 ? 0 : 1);
    }),
  ).pipe(
    Command.withDescription(
      'Report every defined secret that is missing, empty or invalid at a stage, never printing a value.',
    ),
  );

/** `alchemy-shell set NAME`: write a value a person holds, read from standard input or a hidden prompt. */
const setCommand = (hooks: CliHooks) =>
  Command.make(
    'set',
    { replace: replaceFlag, raw: rawFlag, name: nameArg },
    Effect.fn('alchemyShell.set')(function* ({ replace, raw, name }) {
      const args = yield* shell;
      const shellEnv = hooks.shellEnv ?? readProcessEnv();
      const secrets = yield* loadWithFlags(args, shellEnv);

      const collection = yield* requireDefinitions(
        secrets,
        args.config ?? Alchemist.DEFAULT_ENTRYPOINT,
      );

      const { stdinIsTerminal } = yield* Stdio.Stdio;
      const inTerminal = yield* stdinIsTerminal;

      const read =
        hooks.readValue ??
        (() =>
          inTerminal
            ? Prompt.Hidden({
                message: `Value for ${name} (stage ${secrets.stage}, not echoed)`,
              }).pipe(
                Effect.mapError(() =>
                  SecretInputError.make({
                    message: 'Cancelled; nothing was written.',
                  }),
                ),
              )
            : readPipedStdin().pipe(Effect.map(Redacted.make)));

      const input = yield* read(name);

      const value = raw
        ? input
        : input.pipe(Redacted.value, trimTrailingNewline, Redacted.make);

      yield* setSecret(secrets, collection, {
        name,
        value,
        replace,
      }).pipe(
        Effect.provideService(
          References.MinimumLogLevel,
          args.logLevel ?? 'Info',
        ),
      );
      hooks.onExitCode?.(0);
    }),
  ).pipe(
    Command.withDescription(
      "Write a secret a person holds to the stack's secrets store, from standard input or a hidden prompt.",
    ),
  );

/** `alchemy-shell login`: log the alchemy profile in to Infisical in the browser. Loads no stack. */
const loginCommand = (hooks: CliHooks) =>
  Command.make(
    'login',
    { replace: replaceLoginFlag },
    Effect.fn('alchemyShell.login')(function* ({ replace }) {
      const args = yield* shell;

      // Shared with the other commands, so the parser lets them through.
      if ((args.stage ?? args.timeout ?? args.logLevel) !== undefined) {
        return yield* LoginError.make({
          message:
            '`login` takes only --profile, --config and --replace: a login belongs to a profile, not a stage.',
        });
      }

      const message = yield* loginToInfisical({
        shellEnv: hooks.shellEnv ?? readProcessEnv(),
        profile: args.profile,
        entrypoint: args.config,
        replace,
      }).pipe(
        // oxlint-disable-next-line effecttsgo/strict-effect-provide -- only login needs a terminal: every other command keeps the plain output runCli's callers provide
        Effect.provide(hooks.interaction ?? Interaction.layer()),
      );

      yield* printTo('stderr', `${message}\n`);
      hooks.onExitCode?.(0);
    }),
  ).pipe(
    Command.withDescription(
      'Log the alchemy profile in to the Infisical at INFISICAL_DOMAIN with your own account, in the browser.',
    ),
  );

export const makeAlchemyShellCommand = (hooks: CliHooks = {}) =>
  runCommand(hooks).pipe(
    Command.withSubcommands([
      checkCommand(hooks),
      loginCommand(hooks),
      setCommand(hooks),
    ]),
  );

const VALUE_FLAGS = new Set([
  '--stage',
  '--profile',
  '--config',
  '-c',
  '--log-level',
  '--only',
  '--timeout',
]);

const BOOLEAN_FLAGS = new Set([
  '--help',
  '-h',
  '--version',
  '-v',
  '--no-check',
  '--replace',
  '--raw',
]);

const SUBCOMMANDS = new Set(['check', 'login', 'set']);

/**
 * `bun run <script> -- <cmd> <flags>` strips `--` before forwarding arguments
 * to the script. Insert `--` before the first positional executable so flags
 * belonging to the child command (e.g. `bun -e ...`) are not parsed by
 * `alchemy-shell`, while unknown flags before the command are still rejected.
 */
const normalizeArgv = (argv: ReadonlyArray<string>): ReadonlyArray<string> => {
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === undefined) break;

    if (token === '--') return argv;

    if (VALUE_FLAGS.has(token)) {
      i += 1;
      continue;
    }

    if (BOOLEAN_FLAGS.has(token)) continue;

    if (Str.startsWith('-')(token)) continue;

    return SUBCOMMANDS.has(token)
      ? argv
      : [...argv.slice(0, i), '--', ...argv.slice(i)];
  }

  return argv;
};

/**
 * Run the `alchemy-shell` CLI for the given argv (excluding node/bun and
 * script path) and return the numeric exit code.
 */
export const runCli = (
  argv: ReadonlyArray<string>,
  options: Omit<CliHooks, 'onExitCode'> & {
    readonly version?: string | undefined;
  } = {},
): Effect.Effect<number, never, Alchemist.Services> =>
  Effect.gen(function* () {
    let exitCode = 0;

    const hooks: CliHooks = {
      ...options,
      onExitCode: (code) => {
        exitCode = code;
      },
    };

    const run = Command.runWith(makeAlchemyShellCommand(hooks), {
      version: options.version ?? '0.0.0',
    });

    const exit = yield* run(normalizeArgv(argv)).pipe(
      Effect.provideService(
        CliConfig.CliConfig,
        CliConfig.make({ builtIns: [GlobalFlag.Help, GlobalFlag.Version] }),
      ),
      Effect.provideService(Logger.CurrentLoggers, new Set([stderrLogger])),
      Effect.scoped,
      Effect.exit,
    );

    if (Exit.isSuccess(exit)) return exitCode;

    const squashed = Cause.squash(exit.cause);

    // CliError errors are already printed by effect/cli; only print our own failures.
    if (!CliError.isCliError(squashed)) {
      const message =
        Predicate.hasProperty(squashed, 'message') &&
        Predicate.isString(squashed.message)
          ? squashed.message
          : String(squashed);

      yield* Console.error(`alchemy-shell: ${message}`);
    }

    return 1;
  });
