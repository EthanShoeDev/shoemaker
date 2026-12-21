import { constants as osConstants } from 'node:os';

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Function from 'effect/Function';
import * as Match from 'effect/Match';
import * as Option from 'effect/Option';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as Queue from 'effect/Queue';
import * as Record from 'effect/Record';
import * as Stream from 'effect/Stream';

import { maskableValues, maskByteStream } from './mask.ts';

export interface RunCommandOptions {
  readonly command: readonly [string, ...ReadonlyArray<string>];
  readonly env: Readonly<Record<string, string>>;
  readonly loaded: Readonly<Record<string, string>>;
  readonly cwd?: string | undefined;
  readonly stdinIsTty?: boolean | undefined;
  readonly stdoutIsTty?: boolean | undefined;
  readonly stderrIsTty?: boolean | undefined;
  readonly writeStdout?: ((chunk: string) => void) | undefined;
  readonly writeStderr?: ((chunk: string) => void) | undefined;
  readonly forwardSignals?: boolean | undefined;
}

export type ForwardedSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP';

/**
 * The listener for each signal the runner handles. In a terminal, SIGINT gets
 * a listener that does nothing: the terminal already sent it to the child, in
 * the same foreground group. A JS listener rather than SIG_IGN, because an
 * ignored disposition is inherited across exec.
 */
export const signalHandlers = (
  inTerminal: boolean,
  forward: (signal: ForwardedSignal) => void,
): ReadonlyArray<readonly [ForwardedSignal, () => void]> => [
  ['SIGINT', inTerminal ? Function.constVoid : () => forward('SIGINT')],
  ['SIGTERM', () => forward('SIGTERM')],
  ['SIGHUP', () => forward('SIGHUP')],
];

/**
 * Start a command with `ChildProcessSpawner`, inheriting TTY streams
 * untouched and masking loaded secret values (>= 8 chars) on piped
 * stdout/stderr. Returns the child's exit code (or 128 + signal number).
 *
 * The child stays in this process's group and session (`detached: false`), so
 * it keeps the controlling terminal: `/dev/tty` prompts (psql, ssh, sudo) and
 * job control work. In a terminal, Ctrl+C already reaches the whole foreground
 * group, so SIGINT is only caught (keeping this process alive until the child
 * exits), not forwarded, or the child would get it twice. SIGTERM and SIGHUP
 * are sent to this process alone, so they are always forwarded.
 */
export const runWithSecrets = Effect.fn('alchemyShell.runWithSecrets')(
  function* (options: RunCommandOptions) {
    const [executable, ...args] = options.command;
    const secretsToMask = maskableValues(options.loaded);
    const stdoutIsTty = options.stdoutIsTty ?? process.stdout.isTTY;
    const stderrIsTty = options.stderrIsTty ?? process.stderr.isTTY;
    const maskStdout = !stdoutIsTty && secretsToMask.length > 0;
    const maskStderr = !stderrIsTty && secretsToMask.length > 0;

    const writeStdout =
      options.writeStdout ??
      ((chunk: string) => {
        process.stdout.write(chunk);
      });

    const writeStderr =
      options.writeStderr ??
      ((chunk: string) => {
        process.stderr.write(chunk);
      });

    const forwardSignals = options.forwardSignals ?? true;
    const stdinIsTty = options.stdinIsTty ?? process.stdin.isTTY;
    const inTerminal = stdinIsTty || stdoutIsTty || stderrIsTty;

    return yield* Effect.scoped(
      Effect.gen(function* () {
        const child = yield* ChildProcess.make(executable, args, {
          cwd: options.cwd,
          env: options.env,
          extendEnv: false,
          detached: false,
          stdin: 'inherit',
          stdout: maskStdout ? 'pipe' : 'inherit',
          stderr: maskStderr ? 'pipe' : 'inherit',
        });

        if (forwardSignals) {
          // A listener is a plain callback, outside any fiber: it queues the
          // signal for a fiber in this scope, which kills the child.
          const forwarded = yield* Queue.unbounded<ForwardedSignal>();

          const handlers = signalHandlers(inTerminal, (killSignal) => {
            Queue.offerUnsafe(forwarded, killSignal);
          });

          yield* Effect.acquireRelease(
            Effect.sync(() => {
              for (const [signal, handler] of handlers)
                process.on(signal, handler);
            }),
            () =>
              Effect.sync(() => {
                for (const [signal, handler] of handlers)
                  process.off(signal, handler);
              }),
          );

          yield* Stream.fromQueue(forwarded).pipe(
            Stream.runForEach((killSignal) =>
              child.kill({ killSignal }).pipe(Effect.ignore),
            ),
            Effect.forkScoped,
          );
        }

        const stdoutFiber = maskStdout
          ? yield* maskByteStream(child.stdout, secretsToMask).pipe(
              Stream.runForEach((chunk) =>
                Effect.sync(() => writeStdout(chunk)),
              ),
              Effect.forkScoped,
            )
          : undefined;

        const stderrFiber = maskStderr
          ? yield* maskByteStream(child.stderr, secretsToMask).pipe(
              Stream.runForEach((chunk) =>
                Effect.sync(() => writeStderr(chunk)),
              ),
              Effect.forkScoped,
            )
          : undefined;

        const status = yield* child.exitStatus;

        if (stdoutFiber !== undefined) yield* Fiber.join(stdoutFiber);

        if (stderrFiber !== undefined) yield* Fiber.join(stderrFiber);

        return Match.valueTags(status, {
          Exited: ({ code }) => Number(code),
          // 128 + the signal's number, as a shell reports it.
          Signaled: ({ signal }) =>
            Option.match(
              Record.get(
                // SAFETY: os.constants.signals maps each signal name to its number; the cast only lets a name read at run time index it
                osConstants.signals as Readonly<Record<string, number>>,
                signal,
              ),
              { onNone: () => 1, onSome: (num) => 128 + num },
            ),
        });
      }),
    );
  },
);
