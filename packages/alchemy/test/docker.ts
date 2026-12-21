import { NodeServices } from '@effect/platform-node';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

export class DockerFailed extends Schema.TaggedError<
  DockerFailed,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/test/docker/DockerFailed', {
  args: Schema.Array(Schema.String),
  code: Schema.Int,
  stderr: Schema.String,
}) {
  override get message() {
    return `docker ${Arr.join(this.args, ' ')} exited ${this.code}: ${Str.trim(this.stderr)}`;
  }
}

/**
 * `docker` with `args`, its stdout on success. A non-zero exit fails: the
 * spawner's own `string` returns the output whatever the exit code, so a
 * daemon that isn't running looked like one that answered.
 */
export const docker = (...args: ReadonlyArray<string>) =>
  Effect.flatMap(ChildProcessSpawner.ChildProcessSpawner, (spawner) =>
    spawner.spawn(ChildProcess.make('docker', args)),
  ).pipe(
    Effect.flatMap((child) =>
      Effect.all(
        {
          code: Effect.map(child.exitCode, Number),
          stdout: child.stdout.pipe(Stream.decodeText, Stream.mkString),
          stderr: child.stderr.pipe(Stream.decodeText, Stream.mkString),
        },
        { concurrency: 'unbounded' },
      ),
    ),
    Effect.scoped,
    Effect.flatMap(({ code, stdout, stderr }) =>
      code === 0
        ? Effect.succeed(stdout)
        : Effect.fail(DockerFailed.make({ args, code, stderr })),
    ),
  );

/** Whether a Docker daemon answers; the Docker suites skip without one. */
export const dockerAvailable = await Effect.runPromise(
  docker('info').pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
    Effect.provide(NodeServices.layer),
  ),
);
