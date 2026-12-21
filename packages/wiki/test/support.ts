import { NodeServices } from '@effect/platform-node';
import { Array, Effect, FileSystem, Layer, Path, Stream, String } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { layerGit } from '../src/git.ts';

/** A host repo: a `wiki/` folder with pages and a `wiki.config.ts`. */
export const FIXTURE = `${import.meta.dirname}/fixtures/host`;

const PACKAGE = `${import.meta.dirname}/..`;

/** The guide the package ships and serves at `/wiki/guide/`. */
export const GUIDE = `${PACKAGE}/site/guide.md`;

/** Runs `git` in `cwd`; fails with its output on a non-zero exit. */
export const git = Effect.fnUntraced(function* (
  cwd: string,
  ...args: ReadonlyArray<string>
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make('git', args, {
          cwd,
          env: {
            GIT_AUTHOR_NAME: 'Wiki Test',
            GIT_AUTHOR_EMAIL: 'wiki@example.invalid',
            GIT_COMMITTER_NAME: 'Wiki Test',
            GIT_COMMITTER_EMAIL: 'wiki@example.invalid',
          },
          extendEnv: true,
        }),
      );

      const [output, code] = yield* Effect.all(
        [handle.all.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
        { concurrency: 2 },
      );

      if (Number(code) !== 0)
        return yield* Effect.die(`git ${Array.join(args, ' ')}: ${output}`);

      return String.trim(output);
    }),
  );
});

export const commitAll = (root: string, message: string) =>
  Effect.gen(function* () {
    yield* git(root, 'add', '-A');
    yield* git(root, 'commit', '-q', '-m', message);

    return yield* git(root, 'rev-parse', 'HEAD');
  });

/**
 * A copy of the fixture host in a temporary git repo with one commit, so
 * the checks read a history the test controls. `node_modules` links back to
 * this package, so `wiki.config.ts` resolves `effect` and `shoemaker-wiki`.
 */
export const fixtureRepo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: 'wiki-host-' });

  yield* fs.copy(FIXTURE, root, { overwrite: true });
  yield* fs.makeDirectory(path.join(root, 'node_modules'));

  const effect = yield* fs.realPath(path.join(PACKAGE, 'node_modules/effect'));
  const wiki = yield* fs.realPath(PACKAGE);

  yield* fs.symlink(effect, path.join(root, 'node_modules/effect'));
  yield* fs.symlink(wiki, path.join(root, 'node_modules/shoemaker-wiki'));

  yield* fs.writeFileString(path.join(root, '.gitignore'), 'node_modules\n');
  yield* git(root, 'init', '-q', '-b', 'main');
  yield* commitAll(root, 'fixture');

  return root;
});

/** Node's services and git at `root`, as the `wiki` bin provides them. */
export const services = (root: string) =>
  layerGit(root).pipe(Layer.provideMerge(NodeServices.layer));
