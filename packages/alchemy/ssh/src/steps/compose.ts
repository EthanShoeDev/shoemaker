import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Str from 'effect/String';

import type { ExecResult } from '../client.ts';
import { quote } from '../internal/quote.ts';
import {
  applied,
  converged,
  diverged,
  execute,
  type Step,
  type StepPolicy,
} from '../recipe.ts';
import { clientExec, succeeded } from './internal.ts';

export interface ComposeProject {
  /** The directory holding the compose file(s); `docker compose` runs there. */
  dir: string;
  /** `-f` files, in order; Compose's defaults when omitted. */
  files?: ReadonlyArray<string> | undefined;
  /** `--env-file` files, in order. */
  envFiles?: ReadonlyArray<string> | undefined;
  sudo?: boolean | undefined;
}

export interface ComposeInput extends ComposeProject {
  /** A subset of services; the whole project when omitted. */
  services?: ReadonlyArray<string> | undefined;
  /** `--wait`: return once containers are running or healthy. */
  wait?: boolean | undefined;
  /** `--wait-timeout`, in seconds. */
  waitTimeout?: number | undefined;
  /** Services expected to exit (migrations, init jobs), so an exited container is not drift. */
  oneShot?: ReadonlyArray<string> | undefined;
  notify?: ReadonlyArray<string> | undefined;
  policy?: StepPolicy | undefined;
}

export interface ComposeOutput {
  services: ReadonlyArray<string>;
  result: ExecResult | undefined;
}

/** `docker compose` with the project's file flags, followed by `args`. */
export const composeCommand = (project: ComposeProject, args: string) =>
  Arr.join(
    [
      'docker compose',
      ...Arr.map(project.files ?? [], (file) => `-f ${quote(file)}`),
      ...Arr.map(project.envFiles ?? [], (file) => `--env-file ${quote(file)}`),
      args,
    ],
    ' ',
  );

const SECTION = '__containers__';

export interface ComposeInventory {
  configured: ReadonlyArray<string>;
  containers: ReadonlyArray<{ service: string; name: string; state: string }>;
}

/** `config --services`, then the section marker, then `ps -a` as `service name state` lines. */
export const parseComposeInventory = (stdout: string): ComposeInventory => {
  const [services, containers = ''] = Str.split(stdout, `${SECTION}\n`);

  return {
    configured: Arr.filter(
      Arr.map(Str.split(services, '\n'), (line) => Str.trim(line)),
      (line) => line !== '',
    ),
    containers: Arr.flatMap(
      Arr.map(Str.split(containers, '\n'), (line) =>
        Str.split(Str.trim(line), /\s+/),
      ),
      ([service, name, state]) =>
        service !== undefined && name !== undefined && state !== undefined
          ? [{ service, name, state }]
          : [],
    ),
  };
};

/**
 * Containers `up --dry-run` would recreate, by name: its plain progress prints
 * one `Container <name> <action>` line per step.
 */
export const parseRecreated = (output: string) =>
  new Set(
    Arr.flatMap(
      Arr.map(Str.split(output, '\n'), (line) =>
        Str.split(Str.trim(line), /\s+/),
      ),
      ([kind, name, action]) =>
        kind === 'Container' && name !== undefined && action === 'Recreate'
          ? [name]
          : [],
    ),
  );

export const makeComposeStep = (input: ComposeInput): Step<ComposeOutput> => {
  const step = { kind: 'compose', name: input.dir };
  const options = { sudo: input.sudo, cwd: input.dir };
  const oneShot = new Set(input.oneShot);
  const serviceArgs = Arr.map(input.services ?? [], quote);

  const inventory = Effect.gen(function* () {
    const run = yield* clientExec;

    const script = Arr.join(
      [
        composeCommand(input, 'config --services'),
        `echo ${SECTION}`,
        composeCommand(
          input,
          "ps -a --format '{{.Service}} {{.Name}} {{.State}}'",
        ),
      ],
      ' && ',
    );

    const executed = yield* run(script, options);
    const result = yield* succeeded(step, script, executed);

    return parseComposeInventory(result.stdout);
  });

  const recreated = Effect.gen(function* () {
    const run = yield* clientExec;

    const script = `${composeCommand(
      input,
      Arr.join(
        ['--progress plain up -d --dry-run --no-deps', ...serviceArgs],
        ' ',
      ),
    )} 2>&1`;

    const executed = yield* run(script, options);
    const result = yield* succeeded(step, script, executed);

    return parseRecreated(result.stdout);
  });

  // A dry run waits on dependencies it cannot start and would hang on a fresh
  // project, so staleness is asked of Compose only once every wanted service
  // has a running container.
  const pending = Effect.gen(function* () {
    const current = yield* inventory;

    const wanted =
      input.services === undefined
        ? current.configured
        : Arr.filter(input.services, (service) =>
            current.configured.includes(service),
          );

    const down = Arr.filter(
      wanted,
      (service) =>
        !Arr.some(
          current.containers,
          (container) =>
            container.service === service &&
            (oneShot.has(service) || container.state === 'running'),
        ),
    );

    if (down.length > 0) return { current, stale: down };
    const stale = yield* recreated;

    return {
      current,
      stale: Arr.filter(wanted, (service) =>
        Arr.some(
          current.containers,
          (container) =>
            container.service === service && stale.has(container.name),
        ),
      ),
    };
  });

  return {
    ...step,
    notify: input.notify,
    policy: input.policy,
    check: Effect.gen(function* () {
      const { current, stale } = yield* pending;

      return stale.length === 0
        ? converged({ services: current.configured, result: undefined })
        : diverged({ stale }, { up: input.services ?? current.configured });
    }),
    apply: Effect.gen(function* () {
      const run = yield* clientExec;

      const command = composeCommand(
        input,
        Arr.join(
          [
            'up -d',
            ...(input.wait === true ? ['--wait'] : []),
            ...(input.waitTimeout === undefined
              ? []
              : [`--wait-timeout ${input.waitTimeout}`]),
            ...serviceArgs,
          ],
          ' ',
        ),
      );

      const executed = yield* run(command, options);
      const result = yield* succeeded(step, command, executed);
      const after = yield* inventory;

      return applied({ services: after.configured, result });
    }),
  };
};

/**
 * A Compose project brought up with `docker compose up -d`, only when Compose
 * itself would change something.
 *
 * `check` does not recompute Compose's `com.docker.compose.config-hash`:
 * `docker compose config --hash` hashes a service before its `env_file` is
 * folded into `environment` and the label after (Compose v5.0.2), so a
 * service with an `env_file` would read as stale forever. It asks Compose
 * instead: `ps` for services with no container or a stopped one, then
 * `up --dry-run` for the containers Compose would recreate.
 */
export const compose = (input: ComposeInput) => execute(makeComposeStep(input));
