import { InfisicalAuth } from '@alchemy.run/infisical/AuthProvider';
import { assert, describe, it } from '@effect/vitest';
import * as Alchemist from 'alchemy/Alchemist';
import { AuthProviders } from 'alchemy/Auth/AuthProvider';
import * as Interaction from 'alchemy/Interaction';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Base64Url from 'effect/encoding/Base64Url';
import * as Exit from 'effect/Exit';
import * as FileSystem from 'effect/FileSystem';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Path from 'effect/Path';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import { InfisicalBrowserAuth } from '../infisical/src/auth-provider.ts';
import {
  parsePastedLogin,
  startBrowserLogin,
} from '../infisical/src/browser-login.ts';
import { runCli } from '../shell/src/index.ts';
import { captureOutput } from './capture.ts';

const INSTANCE = 'https://secrets.example.test';
const EMAIL = 'me@example.test';
const DAY = 24 * 60 * 60 * 1000;

const Json = Schema.fromJsonString(Schema.Unknown);

const StoredLogin = Schema.fromJsonString(
  Schema.Struct({ values: Schema.Record(Schema.String, Schema.String) }),
);

/** What Infisical's page sends: a JWT that expires `days` from now. */
const handoff = Effect.fn(function* (days: number) {
  const now = yield* Clock.currentTimeMillis;

  const claims = yield* Schema.encodeEffect(Json)({
    exp: Math.floor((now + days * DAY) / 1000),
  });

  const token = `header.${Base64Url.encode(claims)}.signature`;

  const body = yield* Schema.encodeEffect(Json)({
    email: EMAIL,
    JTWToken: token,
    privateKey: '',
  });

  return { token, body };
});

const callbackOf = (url: string) =>
  `http://127.0.0.1:${new URL(url).searchParams.get('callback_port')}/`;

const send = Effect.fn(function* (
  url: string,
  init: {
    readonly method: 'OPTIONS' | 'POST';
    readonly origin: string;
    readonly body?: string;
  },
) {
  const client = yield* HttpClient.HttpClient;

  return yield* HttpClientRequest.make(init.method)(callbackOf(url)).pipe(
    HttpClientRequest.setHeader('origin', init.origin),
    HttpClientRequest.bodyText(init.body ?? '', 'application/json'),
    client.execute,
  );
}, Effect.provide(FetchHttpClient.layer));

/** A terminal whose browser logs in at once, and whose menus pick `choice`. */
const browser = (choice = 'browser') => {
  const opened: Array<string> = [];

  const layer = Layer.effect(
    Interaction.Interaction,
    Effect.gen(function* () {
      const plain = yield* Interaction.Interaction;

      return Interaction.Interaction.of({
        ...plain,
        prompt: {
          ...plain.prompt,
          // SAFETY: the only menu under test offers these string values.
          select: () => Effect.succeed(choice as never),
        },
        browserLogin: (login) =>
          Effect.gen(function* () {
            opened.push(login.url);
            const { body } = yield* handoff(10).pipe(Effect.orDie);
            yield* send(login.url, {
              method: 'POST',
              origin: INSTANCE,
              body,
            }).pipe(Effect.orDie);

            return yield* login.waitFor;
          }),
      });
    }),
  ).pipe(Layer.provide(Interaction.layerNonInteractive()));

  return { opened, layer };
};

const withEnv = (env: Readonly<Record<string, string>>) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const saved = { ...process.env };
      Object.assign(process.env, env);

      return saved;
    }),
    (saved) =>
      Effect.sync(() => {
        for (const name of Rec.keys(env)) {
          Reflect.deleteProperty(process.env, name);
        }

        Object.assign(process.env, saved);
      }),
  );

describe("Infisical's browser login", () => {
  it.live("takes the token only from the instance's own page", () =>
    Effect.gen(function* () {
      const { url, login } = yield* startBrowserLogin(`${INSTANCE}/`);
      assert.isTrue(Str.startsWith(`${INSTANCE}/login?callback_port=`)(url));

      const { token, body } = yield* handoff(10);

      const preflight = yield* send(url, {
        method: 'OPTIONS',
        origin: INSTANCE,
      });

      assert.strictEqual(preflight.status, 204);
      assert.strictEqual(
        preflight.headers['access-control-allow-private-network'],
        'true',
      );
      assert.strictEqual(
        preflight.headers['access-control-allow-origin'],
        INSTANCE,
      );

      const foreign = yield* send(url, {
        method: 'POST',
        origin: 'https://evil.example.test',
        body,
      });

      assert.strictEqual(foreign.status, 403);

      const malformed = yield* send(url, {
        method: 'POST',
        origin: INSTANCE,
        body: '{}',
      });

      assert.strictEqual(malformed.status, 400);

      const accepted = yield* send(url, {
        method: 'POST',
        origin: INSTANCE,
        body,
      });

      assert.strictEqual(accepted.status, 200);

      const result = yield* login;
      assert.strictEqual(result.email, EMAIL);
      assert.strictEqual(Redacted.value(result.token), token);
    }).pipe(Effect.scoped),
  );

  it.live('answers while another request stalls, then closes', () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();

      const { url, login } = yield* startBrowserLogin(INSTANCE).pipe(
        Scope.provide(scope),
      );

      // Starts a body it never finishes.
      yield* HttpClientRequest.post(callbackOf(url)).pipe(
        HttpClientRequest.setHeader('origin', INSTANCE),
        HttpClientRequest.bodyStream(
          Stream.make('{').pipe(Stream.encodeText, Stream.concat(Stream.never)),
        ),
        HttpClient.execute,
        Effect.provide(FetchHttpClient.layer),
        Effect.forkChild,
      );
      yield* Effect.sleep('200 millis');

      const { body } = yield* handoff(10);

      const accepted = yield* send(url, {
        method: 'POST',
        origin: INSTANCE,
        body,
      }).pipe(Effect.timeout('2 seconds'));

      assert.strictEqual(accepted.status, 200);
      const result = yield* login;
      assert.strictEqual(result.email, EMAIL);

      yield* Scope.close(scope, Exit.void).pipe(Effect.timeout('5 seconds'));

      const closed = yield* Effect.exit(
        send(url, { method: 'POST', origin: INSTANCE, body }),
      );

      assert.isTrue(Exit.isFailure(closed));
    }),
  );

  it.live('refuses a body too large to be a login', () =>
    Effect.gen(function* () {
      const { url } = yield* startBrowserLogin(INSTANCE);

      const response = yield* send(url, {
        method: 'POST',
        origin: INSTANCE,
        body: Str.repeat(65 * 1024)(' '),
      });

      assert.strictEqual(response.status, 400);
    }).pipe(Effect.scoped),
  );

  it.live('takes the token the page offers to paste', () =>
    Effect.gen(function* () {
      const { token, body } = yield* handoff(10);
      const result = yield* parsePastedLogin(` ${Base64.encode(body)}\n`);
      assert.strictEqual(Redacted.value(result.token), token);

      const expired = yield* handoff(-1);

      const stale = yield* Effect.flip(
        parsePastedLogin(Base64.encode(expired.body)),
      );

      assert.include(stale.message, 'expired');

      const garbage = yield* Effect.flip(parsePastedLogin('not a token'));
      assert.include(garbage.message, 'not a login token');
    }),
  );

  it.effect('refuses an instance that is not an http(s) URL', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(startBrowserLogin('secrets.example'));
      assert.include(error.message, 'http(s)');
    }).pipe(Effect.scoped),
  );
});

describe('the Infisical provider in alchemy profile', () => {
  const collect = <A, E, R>(use: Effect.Effect<A, E, R>) => {
    const registry: AuthProviders['Service'] = {};

    return use.pipe(
      Effect.provideService(AuthProviders, registry),
      Effect.provide(Alchemist.layer()),
      Effect.scoped,
    );
  };

  const provider = Effect.gen(function* () {
    const { Infisical } = yield* AuthProviders;
    assert.isDefined(Infisical);

    return Infisical;
  });

  for (const [order, register] of [
    [
      'before',
      Effect.andThen(
        Layer.build(InfisicalAuth),
        Layer.build(InfisicalBrowserAuth),
      ),
    ],
    [
      'after',
      Effect.andThen(
        Layer.build(InfisicalBrowserAuth),
        Layer.build(InfisicalAuth),
      ),
    ],
  ] as const) {
    it.live(`offers the browser when upstream registers ${order} it`, () =>
      collect(
        Effect.gen(function* () {
          yield* withEnv({ INFISICAL_DOMAIN: INSTANCE });

          yield* register;
          const infisical = yield* provider;
          const { opened, layer } = browser();

          const config = yield* infisical
            .configure('default')
            .pipe(Effect.provide(layer));

          assert.strictEqual(opened.length, 1);
          assert.strictEqual(config.method, 'access-token');
          assert.propertyVal(config, 'apiBaseUrl', INSTANCE);

          // `alchemy profile refresh`: a user token means logging in again.
          yield* infisical.login('default', config).pipe(Effect.provide(layer));
          assert.strictEqual(opened.length, 2);
        }),
      ),
    );
  }

  it.live("leaves the other methods to upstream's provider", () =>
    collect(
      Effect.gen(function* () {
        yield* Layer.build(InfisicalAuth);
        yield* Layer.build(InfisicalBrowserAuth);
        const infisical = yield* provider;
        const { opened, layer } = browser('other');

        // Upstream's own menu gets the same choice, then prompts for a field,
        // which this terminal can't answer.
        yield* infisical
          .configure('default')
          .pipe(Effect.provide(layer), Effect.flip);
        assert.strictEqual(opened.length, 0);

        const pasted = yield* (
          infisical
            .configureWith?.('default', {
              method: 'access-token',
              values: { token: 'pasted' },
            })
            .pipe(Effect.provide(layer)) ?? Effect.die('no configureWith')
        );

        assert.propertyVal(pasted, 'token', 'pasted');
      }),
    ),
  );
});

describe('alchemy-shell login', () => {
  const run = Effect.fn(
    function* (
      args: ReadonlyArray<string>,
      options: {
        readonly env?: Readonly<Record<string, string>>;
        readonly stored?: Readonly<Record<string, string>>;
      } = {},
    ) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped();
      const dir = path.join(home, 'profiles', 'default');
      const file = path.join(dir, 'infisical.json');

      if (options.stored !== undefined) {
        yield* fs.makeDirectory(dir, { recursive: true });

        const document = yield* Schema.encodeEffect(Json)({
          format: 'alchemy.profile/v1',
          provider: 'Infisical',
          metadata: {},
          values: options.stored,
        });

        yield* fs.writeFileString(file, document);
      }

      yield* withEnv({ ALCHEMY_HOME: home });
      const { opened, layer } = browser();

      const { result: code, stderr } = yield* captureOutput(
        runCli(['--profile', 'default', 'login', ...args], {
          shellEnv: options.env ?? { INFISICAL_DOMAIN: INSTANCE },
          interaction: layer,
        }),
      );

      const values = (yield* fs.exists(file))
        ? (yield* fs
            .readFileString(file)
            .pipe(Effect.flatMap(Schema.decodeEffect(StoredLogin)))).values
        : undefined;

      return { code, stderr, opened, values };
    },
    Effect.provide(Alchemist.layer()),
    Effect.scoped,
  );

  const identity = {
    method: 'universal-auth',
    clientId: 'id',
    clientSecret: 'secret',
    apiBaseUrl: INSTANCE,
  };

  it.live('stores the login in the profile without printing the token', () =>
    Effect.gen(function* () {
      const { code, stderr, values } = yield* run([]);
      assert.strictEqual(code, 0, stderr);
      assert.include(stderr, EMAIL);
      assert.strictEqual(values?.method, 'access-token');
      assert.strictEqual(values?.apiBaseUrl, INSTANCE);
      assert.isDefined(values?.token);
      assert.notInclude(stderr, values?.token ?? '');
    }),
  );

  it.live('logs in again over an earlier user token', () =>
    Effect.gen(function* () {
      const { code, values } = yield* run([], {
        stored: { method: 'access-token', token: 'old', apiBaseUrl: INSTANCE },
      });

      assert.strictEqual(code, 0);
      assert.notStrictEqual(values?.token, 'old');
    }),
  );

  it.live('keeps a machine identity unless told to replace it', () =>
    Effect.gen(function* () {
      const kept = yield* run([], { stored: identity });
      assert.strictEqual(kept.code, 1);
      assert.include(kept.stderr, '--replace');
      assert.strictEqual(kept.opened.length, 0);
      assert.deepStrictEqual(kept.values, identity);

      const replaced = yield* run(['--replace'], { stored: identity });
      assert.strictEqual(replaced.code, 0, replaced.stderr);
      assert.strictEqual(replaced.values?.method, 'access-token');
    }),
  );

  it.live('fails before the browser opens when the stack cannot load', () =>
    Effect.gen(function* () {
      const { code, opened } = yield* run(['-c', 'missing/alchemy.run.ts']);
      assert.strictEqual(code, 1);
      assert.strictEqual(opened.length, 0);
    }),
  );

  it.live('refuses a flag it has no use for before the browser opens', () =>
    Effect.gen(function* () {
      for (const args of [
        ['--stage', 'prod'],
        ['--timeout', '5s'],
        ['--log-level', 'debug'],
      ]) {
        const { code, opened, values } = yield* run(args);
        assert.strictEqual(code, 1, args[0]);
        assert.strictEqual(opened.length, 0);
        assert.isUndefined(values);
      }
    }),
  );

  it.live('needs INFISICAL_DOMAIN', () =>
    Effect.gen(function* () {
      const { code, stderr, opened } = yield* run([], { env: {} });
      assert.strictEqual(code, 1);
      assert.include(stderr, 'INFISICAL_DOMAIN');
      assert.strictEqual(opened.length, 0);
    }),
  );
});
