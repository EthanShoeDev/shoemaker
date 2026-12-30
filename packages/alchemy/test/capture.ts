import * as Arr from 'effect/Array';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Sink from 'effect/Sink';
import * as Stdio from 'effect/Stdio';
import * as TestConsole from 'effect/testing/TestConsole';

/** Runs `self` off a terminal and returns its result with what it printed. */
export const captureOutput = Effect.fnUntraced(function* <A, E, R>(
  self: Effect.Effect<A, E, R>,
  overrides: Partial<Stdio.Stdio> = {},
) {
  const stdio = yield* Stdio.Stdio;
  const console = yield* TestConsole.make;
  const decoder = new TextDecoder();
  const printed = { stdout: '', stderr: '' };

  const capture = (output: 'stdout' | 'stderr') => () =>
    Sink.forEach((chunk: string | Uint8Array) =>
      Effect.sync(() => {
        printed[output] += Predicate.isString(chunk)
          ? chunk
          : decoder.decode(chunk);
      }),
    );

  const result = yield* self.pipe(
    Effect.provideService(
      Stdio.Stdio,
      Stdio.make({
        ...stdio,
        stdoutIsTerminal: Effect.succeed(false),
        stderrIsTerminal: Effect.succeed(false),
        stdout: capture('stdout'),
        stderr: capture('stderr'),
        ...overrides,
      }),
    ),
    Effect.provideService(Console.Console, console),
  );

  const errors = yield* console.errorLines;

  return {
    result,
    stdout: printed.stdout,
    stderr: Arr.join(
      [printed.stderr, ...Arr.map(errors, (line) => `${String(line)}\n`)],
      '',
    ),
  };
});
