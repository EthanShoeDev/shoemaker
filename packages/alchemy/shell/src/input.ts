import { UserFacingError } from 'alchemy/UserFacingError';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

export class SecretInputError extends Schema.TaggedError<
  SecretInputError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/input/SecretInputError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** How long a pipe may stay silent before `set` gives up, so a stdin nobody writes to can't hang it. */
const FIRST_BYTE_TIMEOUT_MS = 3000;

/**
 * Read standard input to its end. Fails when nothing arrives at all within a
 * few seconds, so an agent or CI step with an idle stdin fails instead of
 * hanging.
 */
export const readPipedStdin = (
  stdin: NodeJS.ReadableStream = process.stdin,
  firstByteTimeoutMs: number = FIRST_BYTE_TIMEOUT_MS,
) =>
  Effect.suspend(() => {
    let started = false;

    const read = Effect.callback<string, SecretInputError>((resume) => {
      const chunks: Array<Buffer> = [];

      const onData = (chunk: Buffer | string) => {
        started = true;
        chunks.push(Predicate.isString(chunk) ? Buffer.from(chunk) : chunk);
      };

      const onEnd = () => {
        cleanup();
        resume(Effect.succeed(Buffer.concat(chunks).toString('utf-8')));
      };

      const onError = (error: Error) => {
        cleanup();
        resume(
          Effect.fail(
            SecretInputError.make({
              message: `Could not read standard input: ${error.message}`,
            }),
          ),
        );
      };

      const cleanup = () => {
        stdin.off('data', onData);
        stdin.off('end', onEnd);
        stdin.off('error', onError);
        stdin.pause();
      };

      stdin.on('data', onData);
      stdin.on('end', onEnd);
      stdin.on('error', onError);
      stdin.resume();

      return Effect.sync(cleanup);
    });

    // Once a byte has arrived the read may take as long as the pipe does.
    const idle = Effect.sleep(Duration.millis(firstByteTimeoutMs)).pipe(
      Effect.andThen(
        Effect.suspend(() =>
          started
            ? Effect.never
            : Effect.fail(
                SecretInputError.make({
                  message:
                    'No value arrived on standard input: pipe one in, for example `bun run secrets:set NAME < file`.',
                }),
              ),
        ),
      ),
    );

    return Effect.raceFirst(read, idle);
  });

/**
 * Prompt on a terminal without echoing what is typed. Enter finishes,
 * backspace deletes, Ctrl+C and Ctrl+D cancel.
 */
export const readHiddenLine = (
  prompt: string,
  stdin: NodeJS.ReadStream = process.stdin,
  write: (text: string) => void = (text) => {
    process.stderr.write(text);
  },
) =>
  Effect.callback<string, SecretInputError>((resume) => {
    let value = '';
    const wasRaw = stdin.isRaw;
    write(prompt);
    stdin.setRawMode?.(true);

    const finish = (effect: Effect.Effect<string, SecretInputError>) => {
      stdin.off('data', onData);
      stdin.setRawMode?.(wasRaw);
      stdin.pause();
      write('\n');
      resume(effect);
    };

    const onData = (chunk: Buffer | string) => {
      for (const char of Predicate.isString(chunk)
        ? chunk
        : chunk.toString('utf-8')) {
        if (char === '\r' || char === '\n')
          return finish(Effect.succeed(value));

        if (char === '\u0003' || char === '\u0004') {
          return SecretInputError.make({
            message: 'Cancelled; nothing was written.',
          }).pipe(Effect.fail, finish);
        }

        if (char === '\u007F' || char === '\b') {
          value = Str.slice(0, -1)(value);
          continue;
        }

        value += char;
      }
    };

    stdin.on('data', onData);
    stdin.resume();

    return Effect.sync(() => {
      stdin.off('data', onData);
      stdin.setRawMode?.(wasRaw);
    });
  });
