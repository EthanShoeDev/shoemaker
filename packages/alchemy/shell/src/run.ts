import { constants as osConstants } from "node:os";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as ChildProcess from "effect/process/ChildProcess";
import * as Stream from "effect/Stream";
import { maskableValues, maskByteStream } from "./mask.ts";

export interface RunCommandOptions {
  readonly command: readonly [string, ...ReadonlyArray<string>];
  readonly env: Readonly<Record<string, string>>;
  readonly loaded: Readonly<Record<string, string>>;
  readonly cwd?: string | undefined;
  readonly stdoutIsTty?: boolean | undefined;
  readonly stderrIsTty?: boolean | undefined;
  readonly writeStdout?: ((chunk: string) => void) | undefined;
  readonly writeStderr?: ((chunk: string) => void) | undefined;
  readonly forwardSignals?: boolean | undefined;
}

const signalExitCode = (signal: string): number => {
  const num = osConstants.signals[signal as keyof typeof osConstants.signals];
  return typeof num === "number" ? 128 + num : 1;
};

/**
 * Start a command with `ChildProcessSpawner`, forwarding SIGINT/SIGTERM,
 * inheriting TTY streams untouched, and masking loaded secret values (>= 8
 * chars) on piped stdout/stderr. Returns the child's exit code (or 128 +
 * signal number).
 */
export const runWithSecrets = Effect.fn("alchemyShell.runWithSecrets")(function* (
  options: RunCommandOptions,
) {
  const [executable, ...args] = options.command;
  const secretsToMask = maskableValues(options.loaded);
  const stdoutIsTty = options.stdoutIsTty ?? Boolean(process.stdout.isTTY);
  const stderrIsTty = options.stderrIsTty ?? Boolean(process.stderr.isTTY);
  const maskStdout = !stdoutIsTty && secretsToMask.length > 0;
  const maskStderr = !stderrIsTty && secretsToMask.length > 0;
  const writeStdout = options.writeStdout ?? ((chunk: string) => { process.stdout.write(chunk); });
  const writeStderr = options.writeStderr ?? ((chunk: string) => { process.stderr.write(chunk); });
  const forwardSignals = options.forwardSignals ?? true;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* ChildProcess.make(executable, args, {
        cwd: options.cwd,
        env: options.env,
        extendEnv: false,
        stdin: "inherit",
        stdout: maskStdout ? "pipe" : "inherit",
        stderr: maskStderr ? "pipe" : "inherit",
      });

      if (forwardSignals) {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const onSigint = () => {
              void Effect.runPromise(child.kill({ killSignal: "SIGINT" }).pipe(Effect.ignore));
            };
            const onSigterm = () => {
              void Effect.runPromise(child.kill({ killSignal: "SIGTERM" }).pipe(Effect.ignore));
            };
            process.on("SIGINT", onSigint);
            process.on("SIGTERM", onSigterm);
            return { onSigint, onSigterm };
          }),
          ({ onSigint, onSigterm }) =>
            Effect.sync(() => {
              process.off("SIGINT", onSigint);
              process.off("SIGTERM", onSigterm);
            }),
        );
      }

      const stdoutFiber = maskStdout
        ? yield* maskByteStream(child.stdout, secretsToMask).pipe(
            Stream.runForEach((chunk) => Effect.sync(() => writeStdout(chunk))),
            Effect.forkScoped,
          )
        : undefined;

      const stderrFiber = maskStderr
        ? yield* maskByteStream(child.stderr, secretsToMask).pipe(
            Stream.runForEach((chunk) => Effect.sync(() => writeStderr(chunk))),
            Effect.forkScoped,
          )
        : undefined;

      const status = yield* child.exitStatus;

      if (stdoutFiber !== undefined) yield* Fiber.join(stdoutFiber);
      if (stderrFiber !== undefined) yield* Fiber.join(stderrFiber);

      return status._tag === "Exited" ? Number(status.code) : signalExitCode(status.signal);
    }),
  );
});
