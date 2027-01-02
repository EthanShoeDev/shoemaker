import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Redacted from 'effect/Redacted';
import * as Sink from 'effect/Sink';
import * as Stream from 'effect/Stream';

export interface Call {
  bin: string;
  args: ReadonlyArray<string>;
  stdin: string | undefined;
  env: Record<string, string | Redacted.Redacted | undefined> | undefined;
}

export interface Answer {
  code?: number;
  stdout?: string;
  stderr?: string;
}

/**
 * What the remote shell prints for a command that wrote `stdout` and exited
 * `code`.
 */
export const reported = (
  code: number,
  stdout = '',
  options?: { sudo?: boolean },
) =>
  `${options?.sudo === true ? '__alchemy_ssh_sudo\n' : ''}${stdout}\n__alchemy_ssh_rc=${code}\n`;

/**
 * An `ssh`/`scp` stand-in that records every invocation and answers from
 * `respond`.
 */
export const fakeSsh = (respond: (call: Call) => Answer = () => ({})) => {
  const calls: Call[] = [];
  const encode = (text: string) => new TextEncoder().encode(text);

  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      if (!ChildProcess.isStandardCommand(command)) {
        return yield* Effect.die('the client spawns no pipes');
      }

      const input = command.options.stdin;

      const stdin = Stream.isStream(input)
        ? yield* input.pipe(Stream.decodeText, Stream.mkString)
        : undefined;

      const call = {
        bin: command.command,
        args: Arr.map(command.args, (word) =>
          Redacted.isRedacted(word) ? Redacted.value(word) : word,
        ),
        stdin,
        env: command.options.env,
      };

      calls.push(call);
      const answer = respond(call);

      return ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(1),
        exitCode: Effect.succeed(
          ChildProcessSpawner.ExitCode(answer.code ?? 0),
        ),
        exitStatus: Effect.succeed({
          _tag: 'Exited',
          code: ChildProcessSpawner.ExitCode(answer.code ?? 0),
        }),
        isRunning: Effect.succeed(false),
        kill: () => Effect.void,
        stdin: Sink.drain,
        stdout: Stream.make(encode(answer.stdout ?? '')),
        stderr: Stream.make(encode(answer.stderr ?? '')),
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        unref: Effect.succeed(Effect.void),
      });
    }),
  );

  return {
    calls,
    layer: Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, spawner),
  };
};
