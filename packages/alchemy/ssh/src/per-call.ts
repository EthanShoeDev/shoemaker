import type * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import type * as FileSystem from 'effect/FileSystem';
import * as Function from 'effect/Function';
import type * as Path from 'effect/Path';
import type * as PlatformError from 'effect/PlatformError';
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import type * as Redacted from 'effect/Redacted';
import * as Semaphore from 'effect/Semaphore';
import * as Str from 'effect/String';

import {
  connect,
  type ConnectOptions,
  type ExecOptions,
  type ExecResult,
  type Session,
} from './client.ts';
import { CommandFailed, type ExecError } from './errors.ts';
import type { InvalidKey } from './key.ts';

/** `connect`'s options, without `multiplex`: no call shares a connection. */
export interface ConnectPerCallOptions extends Omit<
  ConnectOptions,
  'multiplex' | 'password' | 'sudoPassword'
> {
  /** Log in with this password. Read on the first call. */
  password?: Config.Config<Redacted.Redacted> | undefined;
  /** For a host whose sudo always asks. Read on the first call. */
  sudoPassword?: Config.Config<Redacted.Redacted> | undefined;
  /**
   * The most connections open at once; later calls wait. For a server that
   * drops logins past a few at a time, as dropbear does. No limit when
   * omitted.
   */
  maxConnections?: number | undefined;
}

/** Everything that stops a call before its command reports an exit code. */
export type PerCallError =
  | ExecError
  | InvalidKey
  | PlatformError.PlatformError
  | Config.ConfigError;

export interface PerCallSession {
  readonly host: string;
  readonly user: string;
  /** Run a command on a new connection. A non-zero exit is returned in `code`. */
  readonly exec: (
    command: string,
    options?: ExecOptions,
  ) => Effect.Effect<ExecResult, PerCallError>;
  /** `exec`, returning stdout; a non-zero exit fails with `CommandFailed`. */
  readonly run: (
    command: string,
    options?: ExecOptions,
  ) => Effect.Effect<string, PerCallError | CommandFailed>;
}

/**
 * `connect` for a provider that manages a device: every call opens a
 * connection of its own, so it can confirm a change over a new one and
 * survives a reboot mid-deploy.
 *
 * Passwords are read once, on the first call, from the `ConfigProvider` in
 * place when this runs. A layer built from it needs no secrets until a
 * resource uses the device.
 */
export const connectPerCall = Effect.fn('Ssh.connectPerCall')(function* (
  options: ConnectPerCallOptions,
) {
  const { password, sudoPassword, maxConnections, ...connectOptions } = options;
  const { host, user } = options;

  const services = yield* Effect.context<
    ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
  >();

  const config = yield* ConfigProvider.ConfigProvider;

  // Suspended: `parse` asks the provider as soon as it is called.
  const passwords = yield* Effect.cached(
    Effect.suspend(() =>
      Effect.all(
        {
          password: password?.parse(config) ?? Effect.undefined,
          sudoPassword: sudoPassword?.parse(config) ?? Effect.undefined,
        },
        { concurrency: 1 },
      ),
    ),
  );

  const limit =
    maxConnections === undefined
      ? Function.identity
      : (yield* Semaphore.make(maxConnections)).withPermits(1);

  const withSession = <A, E>(use: (session: Session) => Effect.Effect<A, E>) =>
    passwords.pipe(
      Effect.flatMap((read) => connect({ ...connectOptions, ...read })),
      Effect.flatMap(use),
      Effect.scoped,
      Effect.provideContext(services),
      limit,
    );

  const exec: PerCallSession['exec'] = (command, execOptions) =>
    withSession((session) => session.exec(command, execOptions));

  const run: PerCallSession['run'] = (command, execOptions) =>
    withSession((session) =>
      session.exec(command, execOptions).pipe(
        Effect.flatMap((result) => {
          if (result.code === 0) return Effect.succeed(result.stdout);

          // After `exec`, which teaches `redact` the command's secret env.
          const shown = session.redact(command);
          const stderr = session.redact(result.stderr);

          return Effect.fail(
            CommandFailed.make({
              message: `\`${Str.slice(shown, 0, 120)}\` exited ${result.code}: ${Str.trim(stderr) || 'no output'}`,
              command: shown,
              code: result.code,
              stderr,
            }),
          );
        }),
      ),
    );

  return { host, user, exec, run } satisfies PerCallSession;
});
