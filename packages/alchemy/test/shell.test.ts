import * as Infisical from '@alchemy.run/infisical';
import { assert, describe, it } from '@effect/vitest';
import * as Alchemy from 'alchemy';
import * as Alchemist from 'alchemy/Alchemist';
import { StackModuleLoader } from 'alchemy/Alchemist/Entrypoint';
import { SuppressMissingProviderConfig } from 'alchemy/Auth/Profile';
import * as Arr from 'effect/Array';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Logger from 'effect/Logger';
import * as Path from 'effect/Path';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as Rec from 'effect/Record';
import * as References from 'effect/References';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import {
  loadStackSecrets,
  makeStreamMasker,
  maskableValues,
  readProcessEnv,
  REDACTED,
  resolveStage,
  runCli,
  runWithSecrets,
  signalHandlers,
} from '../shell/src/index.ts';
import type fixtureStack from './fixtures/shell-stack.ts';

const fixtureStackPath = (path: Path.Path) =>
  path.resolve(import.meta.dirname, './fixtures/shell-stack.ts');

const makeInMemoryStack = (
  secrets: Alchemy.StackSecrets | undefined,
): typeof fixtureStack => {
  const options = {
    providers: Layer.effectDiscard(
      Effect.die(new Error('providers must not build')),
    ),
    // SAFETY: the layer only dies and is never built: the loader reads `secrets` without building state
    state: Layer.effectDiscard(
      Effect.die(new Error('state must not build')),
    ) as never,
  };

  return Alchemy.Stack(
    'mem-app',
    secrets === undefined ? options : { ...options, secrets },
    Effect.succeed({}),
  );
};

const withLoadedStack =
  (stack: Awaited<ReturnType<StackModuleLoader['import']>>['default']) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, StackModuleLoader, {
      import: () => Promise.resolve({ default: stack }),
    });

describe('alchemy-shell loader', () => {
  it.effect(
    'loads stage secrets from fixture stack without building providers or state',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;

        const result = yield* loadStackSecrets({
          entrypoint: fixtureStackPath(path),
          stage: 'prod',
          shellEnv: { USER: 'ethan' },
        });

        assert.strictEqual(result.stage, 'prod');
        assert.deepStrictEqual(result.loaded, {
          DATABASE_URL: 'postgres://db.example/prod-super-secret',
          API_KEY: 'prod-secret-key-987654',
          SHORT_FLAG: '3000',
        });
        assert.strictEqual(result.env.ALCHEMY_STAGE, 'prod');
        assert.strictEqual(
          result.env.DATABASE_URL,
          'postgres://db.example/prod-super-secret',
        );
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'non-prod stage gets dev value, shell override wins, and stray .env is ignored',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const entry = path.join(dir, 'alchemy.run.ts');
        yield* fs.writeFileString(entry, '// placeholder\n');
        yield* fs.writeFileString(
          path.join(dir, '.env'),
          'API_KEY=from-stray-dotenv\nSTRAY_ONLY=nope\n',
        );

        const stack = makeInMemoryStack(({ stage }) => [
          ConfigProvider.layerAdd(
            ConfigProvider.fromEnv({
              env: {
                API_KEY: stage === 'prod' ? 'prod-key' : 'dev-key',
                DATABASE_URL: 'postgres://from-provider',
              },
              preserveEmptyStrings: true,
            }),
            { asPrimary: true },
          ),
        ]);

        const result = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'pr-42',
          shellEnv: {
            DATABASE_URL: 'postgres://from-shell',
            SHELL_ONLY: 'keep-me-123456',
          },
        }).pipe(withLoadedStack(stack));

        assert.strictEqual(result.env.API_KEY, 'dev-key');
        assert.strictEqual(result.env.DATABASE_URL, 'postgres://from-shell');
        assert.strictEqual(result.env.SHELL_ONLY, 'keep-me-123456');
        assert.isUndefined(result.env.STRAY_ONLY);
        assert.strictEqual(result.env.ALCHEMY_STAGE, 'pr-42');
        assert.isUndefined(result.loaded.SHELL_ONLY);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'listed ProcessEnv placed first loses to a later provider, and disabled excludes shell',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const entry = path.join(dir, 'alchemy.run.ts');
        yield* fs.writeFileString(entry, '// placeholder\n');

        const firstShellStack = makeInMemoryStack([
          Alchemy.Secrets.ProcessEnv(),
          ConfigProvider.layerAdd(
            ConfigProvider.fromEnv({
              env: { DATABASE_URL: 'postgres://provider-wins' },
              preserveEmptyStrings: true,
            }),
            { asPrimary: true },
          ),
        ]);

        const firstResult = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'dev',
          shellEnv: {
            DATABASE_URL: 'postgres://shell-loses',
            EXTRA: 'from-shell',
          },
        }).pipe(withLoadedStack(firstShellStack));

        assert.strictEqual(
          firstResult.env.DATABASE_URL,
          'postgres://provider-wins',
        );
        assert.strictEqual(firstResult.env.EXTRA, 'from-shell');

        const disabledShellStack = makeInMemoryStack([
          ConfigProvider.layerAdd(
            ConfigProvider.fromEnv({
              env: { ONLY_SECRET: 'provider-only' },
              preserveEmptyStrings: true,
            }),
            { asPrimary: true },
          ),
          Alchemy.Secrets.ProcessEnv({ disabled: true }),
        ]);

        const disabledResult = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'dev',
          shellEnv: { SHELL_LEAK: 'should-not-appear' },
        }).pipe(withLoadedStack(disabledShellStack));

        assert.strictEqual(disabledResult.env.ONLY_SECRET, 'provider-only');
        assert.isUndefined(disabledResult.env.SHELL_LEAK);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'builds real Infisical.Secrets layer in discovery mode without a network call',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const entry = path.join(dir, 'alchemy.run.ts');
        yield* fs.writeFileString(entry, '// placeholder\n');

        let requests = 0;

        const noNetwork = HttpClient.make(() =>
          Effect.sync(() => {
            requests += 1;
            throw new Error('discovery must not make network calls');
          }),
        );

        const stack = makeInMemoryStack([
          Infisical.Secrets({ project: 'demo', environment: 'dev' }),
        ]);

        const result = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'dev',
          shellEnv: { USER: 'ethan' },
        }).pipe(
          withLoadedStack(stack),
          Effect.provideService(SuppressMissingProviderConfig, true),
          Effect.provideService(HttpClient.HttpClient, noNetwork),
        );

        assert.deepStrictEqual(result.loaded, {});
        assert.strictEqual(requests, 0);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'logs loaded names at debug and count at info, never logging values',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;

        const records: Array<{
          readonly level: string;
          readonly text: string;
        }> = [];

        const capture = Logger.make<unknown, void>(({ logLevel, message }) => {
          const text = Arr.isArray(message)
            ? Arr.join(Arr.map(message, String), ' ')
            : String(message);

          records.push({ level: logLevel, text });
        });

        yield* loadStackSecrets({
          entrypoint: fixtureStackPath(path),
          stage: 'prod',
          shellEnv: { USER: 'ethan' },
        }).pipe(
          Effect.provide(Logger.layer([capture])),
          Effect.provideService(References.MinimumLogLevel, 'Debug'),
        );

        const debugText = Arr.join(
          Arr.map(
            Arr.filter(records, (r) => r.level === 'Debug'),
            (r) => r.text,
          ),
          '\n',
        );

        const infoText = Arr.join(
          Arr.map(
            Arr.filter(records, (r) => r.level === 'Info'),
            (r) => r.text,
          ),
          '\n',
        );

        const allText = Arr.join(
          Arr.map(records, (r) => r.text),
          '\n',
        );

        assert.include(debugText, 'API_KEY');
        assert.include(debugText, 'DATABASE_URL');
        assert.include(debugText, 'SHORT_FLAG');
        assert.include(infoText, 'Loaded 3 values for stage prod');
        assert.notInclude(allText, 'prod-super-secret');
        assert.notInclude(allText, 'prod-secret-key-987654');
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'names shell overrides of loaded values at info, never values, and passes the profile on',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const entry = path.join(dir, 'alchemy.run.ts');
        yield* fs.writeFileString(entry, '// placeholder\n');

        const records: Array<{
          readonly level: string;
          readonly text: string;
        }> = [];

        const capture = Logger.make<unknown, void>(({ logLevel, message }) => {
          const text = Arr.isArray(message)
            ? Arr.join(Arr.map(message, String), ' ')
            : String(message);

          records.push({ level: logLevel, text });
        });

        const stack = makeInMemoryStack([
          ConfigProvider.layerAdd(
            ConfigProvider.fromEnv({
              env: {
                DATABASE_URL: 'postgres://prod-provider-secret',
                API_KEY: 'same-in-both-places',
                REGION: 'eu-west-1',
              },
              preserveEmptyStrings: true,
            }),
            { asPrimary: true },
          ),
        ]);

        const result = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'prod',
          profile: 'work',
          shellEnv: {
            DATABASE_URL: 'postgres://local-shell-value',
            API_KEY: 'same-in-both-places',
          },
        }).pipe(
          withLoadedStack(stack),
          Effect.provide(Logger.layer([capture])),
          Effect.provideService(References.MinimumLogLevel, 'Info'),
        );

        assert.strictEqual(result.env.ALCHEMY_PROFILE, 'work');

        const infoText = Arr.join(
          Arr.map(
            Arr.filter(records, (r) => r.level === 'Info'),
            (r) => r.text,
          ),
          '\n',
        );

        assert.include(
          infoText,
          'The shell environment overrides 1 loaded values for stage prod: DATABASE_URL',
        );
        assert.notInclude(infoText, 'API_KEY');
        assert.notInclude(infoText, 'prod-provider-secret');
        assert.notInclude(infoText, 'local-shell-value');

        records.length = 0;

        const quiet = yield* loadStackSecrets({
          entrypoint: entry,
          stage: 'prod',
          shellEnv: {},
        }).pipe(
          withLoadedStack(stack),
          Effect.provide(Logger.layer([capture])),
          Effect.provideService(References.MinimumLogLevel, 'Info'),
        );

        assert.isUndefined(quiet.env.ALCHEMY_PROFILE);
        assert.isFalse(
          Arr.some(records, (r) => Str.includes('overrides')(r.text)),
        );
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});

describe('alchemy-shell flags and stage resolution', () => {
  it.effect('resolves stage defaults and rejects invalid stage names', () =>
    Effect.gen(function* () {
      const fromUser = yield* resolveStage({
        shellEnv: { USER: 'Ethan.Shoe' },
      });

      assert.strictEqual(fromUser, 'dev_Ethan-Shoe');

      const fromEnv = yield* resolveStage({
        shellEnv: { ALCHEMY_STAGE: 'staging', USER: 'ethan' },
      });

      assert.strictEqual(fromEnv, 'staging');

      const fromFlag = yield* resolveStage({
        stage: 'prod',
        shellEnv: { ALCHEMY_STAGE: 'staging', USER: 'ethan' },
      });

      assert.strictEqual(fromFlag, 'prod');

      const badFlag = yield* Effect.flip(
        resolveStage({ stage: 'bad stage!', shellEnv: {} }),
      );

      assert.strictEqual(
        badFlag._tag,
        'shoemaker-alchemy/stack-secrets/src/load/InvalidStageError',
      );

      const badEnv = yield* Effect.flip(
        resolveStage({ shellEnv: { ALCHEMY_STAGE: '../nope' } }),
      );

      assert.strictEqual(
        badEnv._tag,
        'shoemaker-alchemy/stack-secrets/src/load/InvalidStageError',
      );
    }),
  );

  it.effect('fails naming --config when entrypoint is missing', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const missing = path.join(dir, 'alchemy.run.ts');
      let stderr = '';

      const code = yield* runCli(['-c', missing, '--', 'bun', '-e', '1'], {
        writeStderr: (chunk) => {
          stderr += chunk;
        },
        forwardSignals: false,
      });

      assert.strictEqual(code, 1);
      assert.include(stderr, missing);
      assert.include(stderr, '--config');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('rejects an invalid --stage flag via CLI', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const code = yield* runCli(
        [
          '--stage',
          'bad/stage',
          '-c',
          fixtureStackPath(path),
          '--',
          'bun',
          '-e',
          '1',
        ],
        { forwardSignals: false },
      );

      assert.strictEqual(code, 1);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});

describe('alchemy-shell masker', () => {
  it('masks whole values, split values, and skips short and shell values', () => {
    const values = maskableValues({
      LONG_SECRET: 'super-secret-token-1234',
      SHORT_FLAG: '3000',
    });

    assert.deepStrictEqual(values, ['super-secret-token-1234']);

    const whole = makeStreamMasker(values);
    assert.strictEqual(
      whole.push(
        'token=super-secret-token-1234 port=3000 shell=shell-secret-9999',
      ) + whole.flush(),
      `token=${REDACTED} port=3000 shell=shell-secret-9999`,
    );

    const split = makeStreamMasker(values);
    const part1 = split.push('prefix super-sec');
    const part2 = split.push('ret-token-1234 suffix');
    const tail = split.flush();
    assert.strictEqual(part1 + part2 + tail, `prefix ${REDACTED} suffix`);
  });
});

describe('alchemy-shell process execution', () => {
  it.effect(
    'passes exit code 3, sets ALCHEMY_STAGE, masks piped output, and leaves shell/short values alone',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        let stdout = '';
        let stderr = '';

        const script = Arr.join(
          [
            'const s = process.env.DATABASE_URL;',
            'process.stdout.write(process.env.ALCHEMY_STAGE + "|" + s.slice(0, 12));',
            'process.stdout.write(s.slice(12) + "|" + process.env.SHORT_FLAG + "|" + process.env.SHELL_SECRET);',
            'process.stderr.write("err:" + process.env.API_KEY);',
            'process.exit(3);',
          ],
          '',
        );

        const code = yield* runCli(
          [
            '--stage',
            'prod',
            '-c',
            fixtureStackPath(path),
            '--',
            'bun',
            '-e',
            script,
          ],
          {
            shellEnv: {
              ...readProcessEnv(),
              SHELL_SECRET: 'shell-only-value-9999',
            },
            stdoutIsTty: false,
            stderrIsTty: false,
            writeStdout: (chunk) => {
              stdout += chunk;
            },
            writeStderr: (chunk) => {
              stderr += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 3);
        assert.strictEqual(
          stdout,
          `prod|${REDACTED}|3000|shell-only-value-9999`,
        );
        assert.include(stderr, `err:${REDACTED}`);
        assert.notInclude(stdout, 'prod-super-secret');
        assert.notInclude(stderr, 'prod-secret-key-987654');
        assert.notInclude(stderr, '[object Object]');
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    '--only passes the shell environment plus just the named values',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        let stdout = '';

        const script =
          'const e = process.env; process.stdout.write([e.API_KEY === "prod-secret-key-987654", "DATABASE_URL" in e, "ALCHEMY_STAGE" in e, e.SHELL_ONLY].join("|"))';

        const code = yield* runCli(
          [
            '--stage',
            'prod',
            '-c',
            fixtureStackPath(path),
            '--only',
            'API_KEY',
            'bun',
            '-e',
            script,
          ],
          {
            shellEnv: {
              ...Rec.remove(readProcessEnv(), 'ALCHEMY_STAGE'),
              SHELL_ONLY: 'kept',
            },
            stdoutIsTty: false,
            stderrIsTty: false,
            writeStdout: (chunk) => {
              stdout += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 0);
        assert.strictEqual(stdout, 'true|false|false|kept');
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    '--only fails without spawning on a name the stage did not load',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const marker = path.join(dir, 'spawned.txt');
        let stderr = '';

        const code = yield* runCli(
          [
            '--stage',
            'prod',
            '-c',
            fixtureStackPath(path),
            '--only',
            'API_KEY, NOT_LOADED,NOT_LOADED',
            '--',
            'bun',
            '-e',
            `require('node:fs').writeFileSync('${marker}', 'ran')`,
          ],
          {
            writeStderr: (chunk) => {
              stderr += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 1);
        assert.include(stderr, 'did not load: NOT_LOADED\n');
        assert.notInclude(stderr, 'prod-secret-key-987654');
        const spawned = yield* fs.exists(marker);
        assert.isFalse(spawned);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  // Stage `hang` never finishes loading, so only a check made before the
  // load can fail.
  it.effect('--only fails before loading on a list that names nothing', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const marker = path.join(dir, 'spawned.txt');

      for (const only of ['', ' , ']) {
        let stderr = '';

        const code = yield* runCli(
          [
            '--stage',
            'hang',
            '-c',
            fixtureStackPath(path),
            '--only',
            only,
            '--',
            'bun',
            '-e',
            `require('node:fs').writeFileSync('${marker}', 'ran')`,
          ],
          {
            writeStderr: (chunk) => {
              stderr += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 1, only);
        assert.include(stderr, '--only names no value', only);
      }

      const spawned = yield* fs.exists(marker);
      assert.isFalse(spawned);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('--only masks the values it passes', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      let stdout = '';

      const code = yield* runCli(
        [
          '--stage',
          'prod',
          '-c',
          fixtureStackPath(path),
          '--only',
          'API_KEY',
          '--',
          'bun',
          '-e',
          'process.stdout.write("key:" + process.env.API_KEY)',
        ],
        {
          shellEnv: Rec.remove(readProcessEnv(), 'ALCHEMY_STAGE'),
          stdoutIsTty: false,
          stderrIsTty: false,
          writeStdout: (chunk) => {
            stdout += chunk;
          },
          forwardSignals: false,
        },
      );

      assert.strictEqual(code, 0);
      assert.strictEqual(stdout, `key:${REDACTED}`);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.live('--timeout fails without spawning when the load hangs', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const marker = path.join(dir, 'spawned.txt');
      let stderr = '';

      const code = yield* runCli(
        [
          '--stage',
          'hang',
          '-c',
          fixtureStackPath(path),
          '--timeout',
          '200ms',
          '--',
          'bun',
          '-e',
          `require('node:fs').writeFileSync('${marker}', 'ran')`,
        ],
        {
          writeStderr: (chunk) => {
            stderr += chunk;
          },
          forwardSignals: false,
        },
      );

      assert.strictEqual(code, 1);
      assert.include(stderr, '--timeout 200ms');
      const spawned = yield* fs.exists(marker);
      assert.isFalse(spawned);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.live('--timeout does not count the command run time', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      let stdout = '';

      const code = yield* runCli(
        [
          '--stage',
          'prod',
          '-c',
          fixtureStackPath(path),
          '--timeout',
          '1s',
          '--',
          'bun',
          '-e',
          'setTimeout(() => process.stdout.write("done"), 1500)',
        ],
        {
          stdoutIsTty: false,
          stderrIsTty: false,
          writeStdout: (chunk) => {
            stdout += chunk;
          },
          forwardSignals: false,
        },
      );

      assert.strictEqual(code, 0);
      assert.strictEqual(stdout, 'done');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('--timeout rejects a value that is not a positive duration', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      let stderr = '';

      const code = yield* runCli(
        ['-c', fixtureStackPath(path), '--timeout', 'soon', '--', 'true'],
        {
          writeStderr: (chunk) => {
            stderr += chunk;
          },
          forwardSignals: false,
        },
      );

      assert.strictEqual(code, 1);
      assert.include(stderr, "not 'soon'");
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'failing secret source exits non-zero without spawning command',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        const marker = path.join(dir, 'spawned.txt');
        let stderr = '';

        const code = yield* runCli(
          [
            '--stage',
            'broken',
            '-c',
            fixtureStackPath(path),
            '--',
            'bun',
            '-e',
            `require('node:fs').writeFileSync('${marker}', 'ran')`,
          ],
          {
            writeStderr: (chunk) => {
              stderr += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 1);
        assert.include(stderr, 'Fixture guard rejected this stage');
        const created = yield* fs.exists(marker);
        assert.isFalse(created);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('forwards SIGINT to child and exits with child exit code', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const bin = path.resolve(import.meta.dirname, '../shell/src/bin.ts');

      const child = yield* ChildProcess.make(
        'bun',
        [
          'run',
          bin,
          '--stage',
          'dev',
          '-c',
          fixtureStackPath(path),
          '--',
          'bun',
          '-e',
          'process.on("SIGINT", () => { process.stdout.write("got-sigint"); process.exit(42); }); process.stdout.write("ready\\n"); setInterval(() => {}, 1000);',
        ],
        {
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );

      let out = '';
      let sent = false;
      yield* child.stdout.pipe(
        Stream.decodeText(),
        Stream.runForEach((chunk) =>
          Effect.gen(function* () {
            out += chunk;

            if (!sent && Str.includes('ready')(out)) {
              sent = true;
              yield* child.kill({ killSignal: 'SIGINT' });
            }
          }),
        ),
      );

      const code = yield* child.exitCode;
      assert.strictEqual(Number(code), 42);
      assert.include(out, 'got-sigint');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'forwards child flags when bun run strips -- before the executable',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        let stdout = '';

        const code = yield* runCli(
          [
            '--stage',
            'dev',
            '-c',
            fixtureStackPath(path),
            'bun',
            '-e',
            'process.stdout.write(process.env.ALCHEMY_STAGE ?? "")',
          ],
          {
            stdoutIsTty: false,
            stderrIsTty: false,
            writeStdout: (chunk) => {
              stdout += chunk;
            },
            forwardSignals: false,
          },
        );

        assert.strictEqual(code, 0);
        assert.strictEqual(stdout, 'dev');
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it('catches SIGINT without forwarding in a terminal, and always forwards SIGTERM and SIGHUP', () => {
    const fire = (inTerminal: boolean) => {
      const forwarded: Array<string> = [];

      const handlers = signalHandlers(inTerminal, (signal) => {
        forwarded.push(signal);
      });

      for (const [, handler] of handlers) handler();

      return {
        handled: Arr.map(handlers, ([signal]) => signal),
        forwarded,
      };
    };

    const terminal = fire(true);
    assert.deepStrictEqual(terminal.handled, ['SIGINT', 'SIGTERM', 'SIGHUP']);
    assert.deepStrictEqual(terminal.forwarded, ['SIGTERM', 'SIGHUP']);
    assert.deepStrictEqual(fire(false).forwarded, [
      'SIGINT',
      'SIGTERM',
      'SIGHUP',
    ]);
  });

  it.effect(
    'keeps the child in the runner process group, so the terminal and /dev/tty stay its own',
    () =>
      Effect.gen(function* () {
        let captured = '';
        const env = readProcessEnv();

        const code = yield* runWithSecrets({
          command: ['sh', '-c', 'ps -o pgid= -p $$; ps -o pgid= -p $PPID'],
          env: { PATH: env.PATH ?? '' },
          loaded: { SECRET: 'very-long-secret-value' },
          stdoutIsTty: false,
          stderrIsTty: false,
          writeStdout: (chunk) => {
            captured += chunk;
          },
          forwardSignals: false,
        });

        assert.strictEqual(code, 0);

        const [childGroup, parentGroup] = Arr.map(
          Arr.filter(Str.split(captured, '\n'), Str.isNonEmpty),
          Str.trim,
        );

        assert.isDefined(childGroup);
        assert.strictEqual(childGroup, parentGroup);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('runWithSecrets handles direct invocation', () =>
    Effect.gen(function* () {
      let captured = '';
      const env = readProcessEnv();

      const code = yield* runWithSecrets({
        command: ['bun', '-e', 'process.stdout.write("ok")'],
        env: { PATH: env.PATH ?? '' },
        loaded: { SECRET: 'very-long-secret-value' },
        stdoutIsTty: false,
        stderrIsTty: false,
        writeStdout: (chunk) => {
          captured += chunk;
        },
        forwardSignals: false,
      });

      assert.strictEqual(code, 0);
      assert.strictEqual(captured, 'ok');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});
