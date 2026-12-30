import { UserFacingError } from 'alchemy/UserFacingError';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stdio from 'effect/Stdio';
import * as Stream from 'effect/Stream';

export class SecretInputError extends Schema.TaggedError<
  SecretInputError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/input/SecretInputError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/**
 * Read standard input to its end. Fails when nothing arrives at all within a
 * few seconds, so an agent or CI step with an idle stdin fails instead of
 * hanging.
 */
export const readPipedStdin = Effect.fn('alchemyShell.readPipedStdin')(
  function* () {
    const { stdin } = yield* Stdio.Stdio;
    const started = yield* Deferred.make<void>();

    const read = stdin.pipe(
      Stream.onFirst(() => Deferred.succeed(started, undefined)),
      Stream.decodeText,
      Stream.mkString,
      Effect.mapError((error) =>
        SecretInputError.make({
          message: `Could not read standard input: ${error.message}`,
        }),
      ),
    );

    // Once a byte has arrived the read may take as long as the pipe does.
    const idle = Deferred.await(started).pipe(
      Effect.timeoutOrElse({
        duration: '3 seconds',
        orElse: () =>
          Effect.fail(
            SecretInputError.make({
              message:
                'No value arrived on standard input: pipe one in, for example `bun run secrets:set NAME < file`.',
            }),
          ),
      }),
      Effect.andThen(Effect.never),
    );

    return yield* Effect.raceFirst(read, idle);
  },
);
