import {
  Array,
  Context,
  Effect,
  Layer,
  pipe,
  Schema,
  Stream,
  String,
} from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

/** Git failed, or the wiki is not in a git repository. */
export class GitError extends Schema.TaggedError<
  GitError,
  { readonly brand: unique symbol }
>()('shoemaker-wiki/git/GitError', {
  command: Schema.String,
  output: Schema.String,
}) {
  override get message() {
    return `\`git ${this.command}\` failed: ${String.trim(this.output)}`;
  }
}

/** One commit and the files it changed, relative to the repo root. */
export interface Change {
  readonly commit: string;
  readonly files: ReadonlyArray<string>;
}

/**
 * The repository the wiki lives in, as the checks read it. Paths are
 * relative to the folder holding `wiki/`.
 */
export class Git extends Context.Service<
  Git,
  {
    /** Every file git tracks. */
    readonly tracked: Effect.Effect<ReadonlyArray<string>, GitError>;
    readonly head: Effect.Effect<string, GitError>;
    readonly hasCommit: (commit: string) => Effect.Effect<boolean, GitError>;
    /** The commits after `commit` up to `HEAD`, newest first. */
    readonly changesSince: (
      commit: string,
    ) => Effect.Effect<ReadonlyArray<Change>, GitError>;
    /** Files changed, added or removed and not yet committed. */
    readonly uncommitted: Effect.Effect<ReadonlyArray<string>, GitError>;
    /**
     * The date (`YYYY-MM-DD`) of the last commit to each file under `dir`,
     * by its path from the repo root.
     */
    readonly lastChanged: (
      dir: string,
    ) => Effect.Effect<Readonly<Record<string, string>>, GitError>;
  }
>()('shoemaker-wiki/git') {}

const lines = (text: string) =>
  Array.filter(String.split(text, '\n'), String.isNonEmpty);

/** Git run in `root`, the folder that holds `wiki/`. */
export const layerGit = (root: string) =>
  Layer.effect(
    Git,
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

      const run = (args: ReadonlyArray<string>) =>
        Effect.scoped(
          Effect.gen(function* () {
            const handle = yield* spawner.spawn(
              ChildProcess.make('git', args, {
                cwd: root,
                env: { LC_ALL: 'C' },
                extendEnv: true,
              }),
            );

            const [stdout, stderr, code] = yield* Effect.all(
              [
                handle.stdout.pipe(Stream.decodeText, Stream.mkString),
                handle.stderr.pipe(Stream.decodeText, Stream.mkString),
                handle.exitCode,
              ],
              { concurrency: 3 },
            );

            return { code: Number(code), stdout, stderr };
          }),
        ).pipe(
          Effect.mapError((error) =>
            GitError.make({
              command: Array.join(args, ' '),
              output: error.message,
            }),
          ),
        );

      const output = (args: ReadonlyArray<string>) =>
        Effect.flatMap(run(args), ({ code, stdout, stderr }) =>
          code === 0
            ? Effect.succeed(stdout)
            : Effect.fail(
                GitError.make({
                  command: Array.join(args, ' '),
                  output: stderr,
                }),
              ),
        );

      return {
        tracked: Effect.map(output(['ls-files']), lines),
        head: Effect.map(output(['rev-parse', 'HEAD']), String.trim),
        hasCommit: (commit) =>
          Effect.map(
            run(['cat-file', '-e', `${commit}^{commit}`]),
            ({ code }) => code === 0,
          ),
        changesSince: (commit) =>
          Effect.map(
            output([
              'log',
              '--relative',
              '--name-only',
              '--format=%x00%H',
              `${commit}..HEAD`,
            ]),
            (text) =>
              pipe(
                String.split(text, '\u0000'),
                Array.filter(String.isNonEmpty),
                Array.map((entry) => {
                  const [hash = '', ...files] = lines(entry);

                  return { commit: hash, files };
                }),
              ),
          ),
        lastChanged: (dir) =>
          Effect.map(
            output([
              'log',
              '--relative',
              '--name-only',
              '--format=%x00%cs',
              '--',
              dir,
            ]),
            (text) => {
              const dates: Record<string, string> = {};

              // Newest first, so a file's first date is its last change.
              for (const entry of Array.filter(
                String.split(text, '\u0000'),
                String.isNonEmpty,
              )) {
                const [date = '', ...files] = lines(entry);

                for (const file of files) dates[file] ??= date;
              }

              return dates;
            },
          ),
        uncommitted: Effect.map(
          Effect.all(
            [
              output(['diff', '--relative', '--name-only', 'HEAD']),
              output(['ls-files', '--others', '--exclude-standard']),
            ],
            { concurrency: 2 },
          ),
          ([changed, added]) =>
            Array.dedupe([...lines(changed), ...lines(added)]),
        ),
      };
    }),
  );
