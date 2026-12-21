import { Array, Effect, Logger, Ref } from 'effect';

// What a program logged, and the layer that collects it.
export const captureLogs = Effect.gen(function* () {
  const lines = yield* Ref.make(Array.empty<string>());
  const context = yield* Effect.context();

  const logger = Logger.make((options) => {
    lines.pipe(
      Ref.update(Array.append(Logger.formatLogFmt.log(options))),
      Effect.runSyncWith(context),
    );
  });

  return { lines: Ref.get(lines), layer: Logger.layer([logger]) };
});
