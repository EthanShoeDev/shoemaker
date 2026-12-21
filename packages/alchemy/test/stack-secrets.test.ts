// oxlint-disable-next-line effecttsgo/node-builtin-import -- a real HTTP server stands in for Infisical: the loader supplies its own fetch client
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';

import { assert, describe, it } from '@effect/vitest';
import { StackModuleLoader } from 'alchemy/Alchemist/Entrypoint';
import * as Arr from 'effect/Array';
import * as Cause from 'effect/Cause';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Path from 'effect/Path';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { StackSecrets } from '../stack-secrets/src/index.ts';
import stageStack, {
  DatabaseUrl,
  INFISICAL_FIXTURE_PROJECT,
  PackageToken,
  SigningKey,
  stageLoads,
  Webhook,
} from './fixtures/stage-stack.ts';

const ENTRYPOINT = `${import.meta.dirname}/fixtures/stage-stack.ts`;

const Json = Schema.fromJsonString(Schema.Unknown);

/** Set process environment variables for the effect, then restore them. */
const withProcessEnv =
  (vars: Readonly<Record<string, string>>) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      Effect.sync(() =>
        Arr.map(Rec.toEntries(vars), ([key, value]) => {
          const previous = process.env[key];
          process.env[key] = value;

          return [key, previous] as const;
        }),
      ),
      () => self,
      (previous) =>
        Effect.sync(() => {
          for (const [key, value] of previous) {
            if (value === undefined) {
              Reflect.deleteProperty(process.env, key);
            } else {
              process.env[key] = value;
            }
          }
        }),
    );

/** Serve the fixture stack from memory with extra exports, counting imports. */
/** What the fixture entrypoint exports beside its stack. */
interface ExtraExports {
  readonly alchemyProfile?: string | undefined;
}

const injectModule = (module: ExtraExports) => {
  const counter = { imports: 0 };

  const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
    Effect.provideService(self, StackModuleLoader, {
      import: () => {
        counter.imports += 1;

        return Promise.resolve({ default: stageStack, ...module });
      },
    });

  return { counter, provide };
};

const shellConfig = (env: Readonly<Record<string, string>>) =>
  ConfigProvider.layer(ConfigProvider.fromEnv({ env }));

const failure = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined;

const tagOf = (error: ReturnType<typeof failure>) =>
  Predicate.hasProperty(error, '_tag') ? error._tag : undefined;

const messageOf = (error: ReturnType<typeof failure>) =>
  Predicate.hasProperty(error, 'message') && Predicate.isString(error.message)
    ? error.message
    : '';

describe('StackSecrets.layer', () => {
  it.effect('reads a stage in-process and leaves process.env alone', () =>
    Effect.gen(function* () {
      const token = yield* PackageToken;
      const url = yield* DatabaseUrl;
      const plain = yield* Config.Redacted('DATABASE_URL');
      assert.strictEqual(Redacted.value(token), 'prod-package-token-abcdef');
      assert.strictEqual(url.href, 'postgres://db.example/prod');
      assert.strictEqual(Redacted.value(plain), 'postgres://db.example/prod');
      // oxlint-disable-next-line effecttsgo/process-env-in-effect -- proves the loader wrote nothing to the environment
      assert.isUndefined(process.env.PACKAGE_TOKEN);
    }).pipe(
      Effect.provide(
        StackSecrets.layer({ stage: 'prod', entrypoint: ENTRYPOINT }),
      ),
    ),
  );

  it.effect('applies entries in order, each over what came before', () =>
    Effect.gen(function* () {
      const read = (stage: string) =>
        Effect.all([Config.String('API_URL'), Config.String('DERIVED')], {
          concurrency: 1,
        }).pipe(
          Effect.provide(StackSecrets.layer({ stage, entrypoint: ENTRYPOINT })),
        );

      const [prodUrl, derived] = yield* read('prod');
      const [stagingUrl] = yield* read('staging');
      assert.strictEqual(prodUrl, 'https://prod.example');
      assert.strictEqual(stagingUrl, 'https://shared.example');
      assert.strictEqual(derived, 'shared-value-derived');
    }),
  );

  it.effect('never reads the shell, even when the list names it', () =>
    Effect.gen(function* () {
      const url = yield* Config.String('DATABASE_URL');
      const localOnly = yield* Effect.exit(Config.String('LOCAL_ONLY'));
      assert.strictEqual(url, 'postgres://db.example/prod');
      assert.isTrue(Exit.isFailure(localOnly));
    }).pipe(
      Effect.provide(
        StackSecrets.layer({ stage: 'prod', entrypoint: ENTRYPOINT }).pipe(
          Layer.provide(
            shellConfig({
              DATABASE_URL: 'postgres://dev-shell',
              LOCAL_ONLY: 'x',
            }),
          ),
        ),
      ),
      withProcessEnv({ DATABASE_URL: 'postgres://dev-shell', LOCAL_ONLY: 'x' }),
    ),
  );

  it.effect('rejects an invalid stage before importing the entrypoint', () =>
    Effect.gen(function* () {
      const { counter, provide } = injectModule({});

      const exit = yield* Effect.exit(
        Config.String('API_URL').pipe(
          Effect.provide(
            StackSecrets.layer({ stage: 'Prod Env', entrypoint: ENTRYPOINT }),
          ),
          provide,
        ),
      );

      const error = failure(exit);
      assert.strictEqual(counter.imports, 0);
      assert.strictEqual(
        tagOf(error),
        'shoemaker-alchemy/stack-secrets/src/load/InvalidStageError',
      );
      assert.include(messageOf(error), "'Prod Env'");
    }),
  );

  it.effect('names the entrypoint it could not find', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Config.String('API_URL').pipe(
          Effect.provide(
            StackSecrets.layer({
              stage: 'prod',
              entrypoint: '/nonexistent/alchemy.run.ts',
            }),
          ),
        ),
      );

      const error = failure(exit);
      assert.strictEqual(
        tagOf(error),
        'shoemaker-alchemy/stack-secrets/src/stack-secrets/StackSecretsError',
      );
      assert.include(messageOf(error), "'/nonexistent/alchemy.run.ts'");
    }),
  );

  it.effect('loads an absolute entrypoint from another working directory', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const absolute = path.resolve(ENTRYPOINT);

      const url = yield* Effect.acquireUseRelease(
        Effect.sync(() => {
          const previous = process.cwd();
          process.chdir(tmpdir());

          return previous;
        }),
        () =>
          Config.String('DATABASE_URL').pipe(
            Effect.provide(
              StackSecrets.layer({ stage: 'prod', entrypoint: absolute }),
            ),
          ),
        (previous) => Effect.sync(() => process.chdir(previous)),
      );

      assert.strictEqual(url, 'postgres://db.example/prod');
    }).pipe(Effect.provide(Path.layer)),
  );

  it.effect('reports a provider failure with the stage and its message', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Config.String('API_URL').pipe(
          Effect.provide(
            StackSecrets.layer({ stage: 'broken', entrypoint: ENTRYPOINT }),
          ),
        ),
      );

      const error = failure(exit);
      assert.strictEqual(
        tagOf(error),
        'shoemaker-alchemy/stack-secrets/src/stack-secrets/StackSecretsError',
      );
      assert.isTrue(
        Predicate.hasProperty(error, 'stage') && error.stage === 'broken',
      );
      assert.include(messageOf(error), 'Fixture guard rejected this stage');
    }),
  );
});

describe('StackSecrets profile', () => {
  const profileUnder = (
    module: ExtraExports,
    options: { readonly profile?: string; readonly shell?: string } = {},
  ) =>
    Config.String('SEEN_PROFILE').pipe(
      Effect.provide(
        StackSecrets.layer(
          options.profile === undefined
            ? { stage: 'prod', entrypoint: ENTRYPOINT }
            : {
                stage: 'prod',
                entrypoint: ENTRYPOINT,
                profile: options.profile,
              },
        ).pipe(
          Layer.provide(
            shellConfig(
              options.shell === undefined
                ? {}
                : { ALCHEMY_PROFILE: options.shell },
            ),
          ),
        ),
      ),
      injectModule(module).provide,
    );

  it.effect(
    'takes the option, then the entrypoint export, then the shell',
    () =>
      Effect.gen(function* () {
        const fromOption = yield* profileUnder(
          { alchemyProfile: 'from-export' },
          { profile: 'ci', shell: 'from-shell' },
        );

        const fromExport = yield* profileUnder(
          { alchemyProfile: 'from-export' },
          { shell: 'from-shell' },
        );

        const fromShell = yield* profileUnder(
          { alchemyProfile: undefined },
          { shell: 'from-shell' },
        );

        const unset = yield* profileUnder({});
        assert.strictEqual(fromOption, 'ci');
        assert.strictEqual(fromExport, 'from-export');
        assert.strictEqual(fromShell, 'from-shell');
        assert.strictEqual(unset, 'none');
      }),
  );
});

describe('StackSecrets require', () => {
  it.effect(
    'passes when every required value is present, and an absent optional one',
    () =>
      Effect.gen(function* () {
        const webhook = yield* Webhook;
        assert.isTrue(Option.isNone(webhook));
      }).pipe(
        Effect.provide(
          StackSecrets.layer({
            stage: 'prod',
            entrypoint: ENTRYPOINT,
            require: [SigningKey, PackageToken, DatabaseUrl, Webhook],
          }),
        ),
      ),
  );

  it.effect('fails once for every failing value, without printing any', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Effect.void.pipe(
          Effect.provide(
            StackSecrets.layer({
              stage: 'dev_alice',
              entrypoint: ENTRYPOINT,
              require: [SigningKey, PackageToken, DatabaseUrl, Webhook],
            }),
          ),
        ),
      );

      const error = failure(exit);
      assert.strictEqual(
        tagOf(error),
        'shoemaker-alchemy/stack-secrets/src/stack-secrets/MissingSecretsError',
      );

      const findings =
        Predicate.hasProperty(error, 'findings') && Arr.isArray(error.findings)
          ? error.findings
          : [];

      assert.deepStrictEqual(
        Arr.map(findings, (finding) =>
          Predicate.hasProperty(finding, 'status') &&
          Predicate.hasProperty(finding, 'definition') &&
          Predicate.hasProperty(finding.definition, 'name')
            ? [finding.definition.name, finding.status]
            : [],
        ),
        [
          ['SIGNING_KEY', 'empty'],
          ['PACKAGE_TOKEN', 'missing'],
          ['DATABASE_URL', 'invalid'],
        ],
      );
      const message = messageOf(error);
      assert.include(message, 'Release signing key');
      assert.include(message, 'Package registry token');
      assert.notInclude(message, 'MARKER-dev-url');
      assert.isTrue(Exit.isFailure(exit));

      if (Exit.isFailure(exit)) {
        assert.notInclude(Cause.pretty(exit.cause), 'MARKER-dev-url');
      }
    }),
  );
});

describe('StackSecrets.loader and at', () => {
  it.effect('reads two stages, loading each and the entrypoint once', () =>
    Effect.gen(function* () {
      const { counter, provide } = injectModule({});
      const prodBefore = stageLoads('prod');
      const stagingBefore = stageLoads('staging');

      const values = yield* Effect.gen(function* () {
        const from = yield* DatabaseUrl.pipe(StackSecrets.at('prod'));
        const to = yield* DatabaseUrl.pipe(StackSecrets.at('staging'));
        yield* Effect.forEach(
          Arr.range(1, 4),
          () => Config.String('API_URL').pipe(StackSecrets.at('prod')),
          { concurrency: 1 },
        );

        return [from.href, to.href];
      }).pipe(
        Effect.provide(StackSecrets.loader({ entrypoint: ENTRYPOINT })),
        provide,
      );

      assert.deepStrictEqual(values, [
        'postgres://db.example/prod',
        'postgres://db.example/staging',
      ]);
      assert.strictEqual(stageLoads('prod') - prodBefore, 1);
      assert.strictEqual(stageLoads('staging') - stagingBefore, 1);
      assert.strictEqual(counter.imports, 1);
    }),
  );

  it.effect('shares one load between concurrent first reads', () =>
    Effect.gen(function* () {
      const before = stageLoads('pr-7');
      yield* Effect.forEach(
        Arr.range(1, 5),
        () => Config.String('API_URL').pipe(StackSecrets.at('pr-7')),
        { concurrency: 'unbounded' },
      ).pipe(Effect.provide(StackSecrets.loader({ entrypoint: ENTRYPOINT })));
      assert.strictEqual(stageLoads('pr-7') - before, 1);
    }),
  );

  it.effect('loads a stage again after a failed load', () =>
    Effect.gen(function* () {
      const before = stageLoads('flaky');

      const [first, second] = yield* Effect.gen(function* () {
        const failed = yield* Effect.exit(
          Config.String('API_URL').pipe(StackSecrets.at('flaky')),
        );

        const loaded = yield* Config.String('API_URL').pipe(
          StackSecrets.at('flaky'),
        );

        return [failed, loaded] as const;
      }).pipe(Effect.provide(StackSecrets.loader({ entrypoint: ENTRYPOINT })));

      assert.strictEqual(
        first.pipe(failure, tagOf),
        'shoemaker-alchemy/stack-secrets/src/stack-secrets/StackSecretsError',
      );
      assert.strictEqual(second, 'https://shared.example');
      assert.strictEqual(stageLoads('flaky') - before, 2);
    }),
  );

  // Live clock: under the test clock the timeout would never fire.
  it.live('lets a hung load be interrupted', () =>
    Effect.gen(function* () {
      const result = yield* Config.String('API_URL').pipe(
        StackSecrets.at('hang'),
        Effect.timeout('200 millis'),
        Effect.exit,
        Effect.provide(StackSecrets.loader({ entrypoint: ENTRYPOINT })),
      );

      assert.isTrue(Exit.isFailure(result));
    }),
  );

  it.effect('checks required values for one block', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Effect.void.pipe(
          StackSecrets.at('staging', { require: [PackageToken] }),
          Effect.provide(StackSecrets.loader({ entrypoint: ENTRYPOINT })),
        ),
      );

      assert.strictEqual(
        exit.pipe(failure, tagOf),
        'shoemaker-alchemy/stack-secrets/src/stack-secrets/MissingSecretsError',
      );
    }),
  );
});

// What the fake Infisical serves: one secret, to a request with the token.
const secretRow = (key: string, value: string) => ({
  id: key,
  _id: key,
  workspace: INFISICAL_FIXTURE_PROJECT,
  environment: 'prod',
  version: 1,
  type: 'shared',
  secretKey: key,
  secretValue: value,
  secretComment: '',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  secretValueHidden: false,
});

const fakeInfisicalServer = (
  requests: Array<string>,
  bodies: { readonly ok: string; readonly unauthorized: string },
) =>
  Effect.acquireRelease(
    Effect.callback<Server>((resume) => {
      const server = createServer((request, response) => {
        requests.push(request.url ?? '');

        if (request.headers.authorization !== 'Bearer test-token') {
          response.writeHead(401, { 'content-type': 'application/json' });
          response.end(bodies.unauthorized);

          return;
        }

        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(bodies.ok);
      });

      server.listen(0, '127.0.0.1', () => resume(Effect.succeed(server)));
    }),
    (server) =>
      Effect.callback<void>((resume) => {
        server.close(() => resume(Effect.void));
      }),
  );

describe('StackSecrets with Infisical', () => {
  it.effect(
    'logs in with the shell credentials and still ignores shell values',
    () =>
      Effect.gen(function* () {
        const requests: Array<string> = [];

        const server = yield* fakeInfisicalServer(requests, {
          ok: yield* Schema.encodeEffect(Json)({
            secrets: [secretRow('FROM_INFISICAL', 'infisical-value-123456')],
            imports: [],
          }),
          unauthorized: yield* Schema.encodeEffect(Json)({
            statusCode: 401,
            message: 'bad token',
            error: 'Unauthorized',
          }),
        });

        const address = server.address();
        const port = Predicate.hasProperty(address, 'port') ? address.port : 0;

        const value = yield* Config.String('FROM_INFISICAL').pipe(
          Effect.provide(
            StackSecrets.layer({ stage: 'infisical', entrypoint: ENTRYPOINT }),
          ),
          withProcessEnv({
            INFISICAL_TOKEN: 'test-token',
            INFISICAL_API_URL: `http://127.0.0.1:${port}`,
            FROM_INFISICAL: 'shell-value',
          }),
        );

        assert.strictEqual(value, 'infisical-value-123456');
        assert.isTrue(Arr.some(requests, Str.startsWith('/api/v4/secrets')));
      }).pipe(Effect.scoped),
  );
});

describe('StackSecrets module', () => {
  it('exports only layer, loader, at, the service and its errors', () => {
    const names = Arr.sort(
      Arr.filter(Rec.keys(StackSecrets), (key) => !Str.endsWith('Error')(key)),
      Order.String,
    );

    assert.deepStrictEqual(names, ['StackSecrets', 'at', 'layer', 'loader']);
  });

  it('builds a layer without loading anything', () => {
    assert.isTrue(
      Layer.isLayer(
        StackSecrets.layer({ stage: 'prod', entrypoint: '/does/not/exist.ts' }),
      ),
    );
  });
});
