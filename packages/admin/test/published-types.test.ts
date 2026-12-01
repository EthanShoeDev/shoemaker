import { NodeServices } from '@effect/platform-node';
import { assert, it } from '@effect/vitest';
import { Effect, FileSystem, Path, Schema, Stream } from 'effect';
import { ChildProcess } from 'effect/process';

const PACKAGE = `${import.meta.dirname}/..`;
const BUILD_TIMEOUT = 60_000;

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

// A project's use of the package, compiled against the declarations tsdown
// publishes. The other tests import the source, where TypeScript relates
// types that the emitted declarations spell out differently: 0.1.1 published
// `ac` as an object type that `adminPlugin` refused, and exporting the plugin
// failed under declaration output, the base config's default, since its type
// could not be named.
const CONSUMER = `import { auditProduct, usersProduct } from 'shoemaker-admin';
import { defineAccess } from 'shoemaker-admin/access';
import { adminPlugin } from 'shoemaker-admin/better-auth';

export const access = defineAccess({
  products: [usersProduct, auditProduct],
  statements: { project: ['create', 'read', 'write'], agent: ['run'] },
  roles: { member: { project: ['create', 'read', 'write'], agent: ['run'] } },
  publicStatements: { project: ['create', 'read', 'write'], agent: ['run'] },
});

export const plugin = adminPlugin(access);

// Proves the types are real: an action no source defines is refused.
// @ts-expect-error -- 'fly' is not an action of 'project'
defineAccess({ statements: { project: ['read'] }, roles: { pilot: { project: ['fly'] } } });
`;

const run = Effect.fnUntraced(function* (
  args: ReadonlyArray<string>,
  cwd: string,
) {
  const handle = yield* ChildProcess.make('bun', ['run', ...args], { cwd });
  const [output, code] = yield* Effect.all(
    [handle.all.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
    { concurrency: 2 },
  );
  assert.strictEqual(Number(code), 0, output);
});

it.layer(NodeServices.layer)('the published declarations', (it) => {
  it.effect(
    'typecheck a project that passes defineAccess to adminPlugin',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        // Inside the package, so the declarations resolve its dependencies.
        const cache = path.join(PACKAGE, 'node_modules', '.cache');
        yield* fs.makeDirectory(cache, { recursive: true });
        const root = yield* fs.makeTempDirectoryScoped({ directory: cache });
        const dist = path.join(root, 'dist');
        yield* run(
          ['tsdown', '--logLevel', 'error', '--out-dir', dist],
          PACKAGE,
        );
        yield* fs.writeFileString(path.join(root, 'consumer.ts'), CONSUMER);
        const tsconfig = yield* encodeJson({
          extends: path.resolve(
            PACKAGE,
            '../typescript-config/tsconfig.base.json',
          ),
          compilerOptions: {
            paths: {
              'shoemaker-admin': ['./dist/index.d.mts'],
              'shoemaker-admin/*': ['./dist/*.d.mts'],
            },
          },
          include: ['consumer.ts'],
        });
        yield* fs.writeFileString(path.join(root, 'tsconfig.json'), tsconfig);
        yield* run(['tsc', '-p', root], PACKAGE);
      }).pipe(Effect.scoped),
    BUILD_TIMEOUT,
  );
});
