import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Array, Effect, Schema, Stream, String } from 'effect';
import { Digest } from 'effect/crypto';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/scripts/lib/run/CommandFailed', {
  command: Schema.String,
  code: Schema.Finite,
  output: Schema.String,
}) {
  override get message() {
    const tail = Array.join(String.split(this.output, '\n').slice(-40), '\n');

    return `\`${this.command}\` exited ${this.code}\n${tail}`;
  }
}

export interface RunOptions {
  readonly cwd?: string;
  readonly env?: Record<string, string>;
}

// Runs a command quietly and returns its exit code and combined output.
export const capture = Effect.fnUntraced(function* (
  command: string,
  args: ReadonlyArray<string>,
  options: RunOptions = {},
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, {
          cwd: options.cwd,
          env: options.env,
          extendEnv: true,
        }),
      );

      const [output, code] = yield* Effect.all(
        [handle.all.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
        { concurrency: 2 },
      );

      return { code: Number(code), output };
    }),
  );
});

// Runs a command quietly; a non-zero exit fails with its output.
export const run = Effect.fnUntraced(function* (
  command: string,
  args: ReadonlyArray<string>,
  options: RunOptions = {},
) {
  const result = yield* capture(command, args, options);

  if (result.code !== 0) {
    return yield* CommandFailed.make({
      command: Array.join([command, ...args], ' '),
      code: result.code,
      output: result.output,
    });
  }

  return result.output;
});

// Runs a command attached to the terminal, so it can also prompt.
export const runInherit = Effect.fnUntraced(function* (
  command: string,
  args: ReadonlyArray<string>,
  options: RunOptions = {},
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(command, args, {
      cwd: options.cwd,
      env: options.env,
      extendEnv: true,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    }),
  );

  const code = Number(exitCode);

  if (code !== 0) {
    return yield* CommandFailed.make({
      command: Array.join([command, ...args], ' '),
      code,
      output: '',
    });
  }
});

// Entry point for every script: Bun's platform services, a fetch-backed
// HttpClient and Web Crypto digests, then runMain.
export const runScript = <A, E>(
  program: Effect.Effect<
    A,
    E,
    BunServices.BunServices | HttpClient.HttpClient | Digest.Digest
  >,
) =>
  program.pipe(
    Effect.provide([
      BunServices.layer,
      FetchHttpClient.layer,
      Digest.layerWebCrypto,
    ]),
    BunRuntime.runMain,
  );
