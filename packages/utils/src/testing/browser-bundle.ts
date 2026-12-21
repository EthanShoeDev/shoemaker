import { Array, Effect, FileSystem, Path, Record, Schema } from 'effect';
import { ChildProcess } from 'effect/process';

const Bundle = Schema.fromJsonString(
  Schema.Struct({
    outputs: Schema.Record(
      Schema.String,
      Schema.Struct({
        inputs: Schema.Record(
          Schema.String,
          Schema.Struct({ bytesInOutput: Schema.Finite }),
        ),
      }),
    ),
  }),
);

export class BundleFailed extends Schema.TaggedError<
  BundleFailed,
  { readonly brand: unique symbol }
>()('shoemaker-utils/testing/browser-bundle/BundleFailed', {
  entry: Schema.String,
  exitCode: Schema.Finite,
}) {
  override get message() {
    return `${this.entry} cannot be bundled (bun build exited with ${this.exitCode}).`;
  }
}

// The files whose code a browser gets when it imports the entry. What nothing
// uses is left out, so a file here is one that cannot be.
export const browserBundle = (entry: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const outdir = yield* fs.makeTempDirectoryScoped();
    const report = path.join(outdir, 'report.json');

    const handle = yield* ChildProcess.make(
      'bun',
      ['build', entry, '--target=browser', '--minify', '--outdir', outdir]
        // Bun reads the metafile's path only as one argument.
        .concat(`--metafile=${report}`),
      { stdout: 'ignore', stderr: 'inherit' },
    );

    const code = yield* handle.exitCode;

    if (Number(code) !== 0) {
      return yield* BundleFailed.make({ entry, exitCode: Number(code) });
    }

    const { outputs } = yield* Effect.flatMap(
      fs.readFileString(report),
      Schema.decodeEffect(Bundle),
    );

    return Array.flatMap(Record.values(outputs), ({ inputs }) =>
      Record.keys(
        Record.filter(inputs, ({ bytesInOutput }) => bytesInOutput > 0),
      ),
    );
  }).pipe(Effect.scoped);
