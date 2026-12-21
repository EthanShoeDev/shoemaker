// oxlint-disable-next-line effecttsgo/node-builtin-import -- a real HTTP server stands in for Gitea: a renamed repository's redirect is followed by fetch
import { createServer, type Server } from 'node:http';

import { assert, describe, it } from '@effect/vitest';
import { adopt } from 'alchemy/AdoptPolicy';
import { provideFreshArtifactStore } from 'alchemy/Artifacts';
import { AuthProviders } from 'alchemy/Auth/AuthProvider';
import * as Deploy from 'alchemy/Deploy';
import { layerNonInteractive } from 'alchemy/Interaction';
import * as Secrets from 'alchemy/Secrets';
import { make as makeStack } from 'alchemy/Stack';
import { inMemoryState } from 'alchemy/State';
import * as Arr from 'effect/Array';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import * as Gitea from '../gitea/src/index.ts';

// Gitea 28's Actions API over HTTP, deployed to by alchemy's own engine with
// the public `providers()`: it stores names in upper case, finds repositories
// in any case, and redirects a renamed repository's old path with a 301.

const TOKEN = 'test-token';
const PAGE_SIZE = 2;

interface Repo {
  readonly owner: string;
  name: string;
  readonly secrets: Map<string, string>;
  readonly variables: Map<string, string>;
}

const Body = Schema.fromJsonString(
  Schema.Struct({
    data: Schema.optional(Schema.String),
    value: Schema.optional(Schema.String),
  }),
);

const Json = Schema.fromJsonString(Schema.Unknown);

interface Reply {
  readonly status: number;
  readonly json?: unknown;
  readonly location?: string;
}

const failed = (status: number, message: string): Reply => ({
  status,
  json: { message, url: 'https://gitea.test/api/swagger' },
});

const RESERVED = /^(?:gitea_|github_|ci$)/iu;

const makeGitea = () => {
  const repos: Array<Repo> = [];
  const moved = new Map<string, Repo>();
  const sent: Array<string> = [];

  const repo = (owner: string, name: string) => {
    const made: Repo = {
      owner,
      name,
      secrets: new Map(),
      variables: new Map(),
    };

    repos.push(made);

    return made;
  };

  const rename = (found: Repo, name: string) => {
    moved.set(Str.toLowerCase(`${found.owner}/${found.name}`), found);
    found.name = name;
  };

  const secretRoute = (
    { secrets }: Repo,
    method: string,
    name: string | undefined,
    page: number,
    data: string | undefined,
  ): Reply => {
    if (name === undefined) {
      const names = Arr.sort([...secrets.keys()], Order.String);

      return {
        status: 200,
        json: Arr.map(
          names.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
          (each) => ({
            name: each,
            description: '',
            created_at: '2026-12-10T00:00:00Z',
          }),
        ),
      };
    }

    const exists = secrets.has(name);

    if (method === 'DELETE') {
      secrets.delete(name);

      return exists ? { status: 204 } : failed(404, 'secret not found');
    }

    if (RESERVED.test(name)) return failed(400, 'name is reserved');
    secrets.set(name, data ?? '');

    return { status: exists ? 204 : 201 };
  };

  const variableRoute = (
    { variables }: Repo,
    method: string,
    name: string,
    value: string | undefined,
  ): Reply => {
    const data = variables.get(name);

    if (method === 'POST') {
      if (data !== undefined) return failed(409, 'variable already exists');
      variables.set(name, value ?? '');

      return { status: 201 };
    }

    if (data === undefined) return failed(404, 'variable not found');

    if (method === 'GET') {
      return {
        status: 200,
        json: { owner_id: 0, repo_id: 1, name, data, description: '' },
      };
    }

    if (method === 'PUT') variables.set(name, value ?? '');
    else variables.delete(name);

    return { status: 204 };
  };

  const answer = (method: string, url: URL, body: typeof Body.Type): Reply => {
    const [owner, name, , kind, item] = Str.split(
      Str.replace('/api/v1/repos/', '')(url.pathname),
      '/',
    );

    const path = Str.toLowerCase(`${owner}/${name}`);

    const found = Option.getOrUndefined(
      Arr.findFirst(
        repos,
        (each) => Str.toLowerCase(`${each.owner}/${each.name}`) === path,
      ),
    );

    if (found === undefined) {
      const target = moved.get(path);

      return target === undefined
        ? failed(404, 'repository not found')
        : {
            status: 301,
            location: Str.replace(
              `${owner}/${name}`,
              `${target.owner}/${target.name}`,
            )(url.pathname),
          };
    }

    const key = item === undefined ? undefined : Str.toUpperCase(item);

    if (kind === 'secrets') {
      const page = Number(url.searchParams.get('page') ?? '1');

      return secretRoute(found, method, key, page, body.data);
    }

    if (kind === 'variables' && key !== undefined) {
      return variableRoute(found, method, key, body.value);
    }

    const base = `https://gitea.test/${found.owner}/${found.name}`;

    return {
      status: 200,
      json: {
        id: 1,
        owner: { id: 1, login: found.owner },
        name: found.name,
        full_name: `${found.owner}/${found.name}`,
        default_branch: 'main',
        html_url: base,
        clone_url: `${base}.git`,
        ssh_url: `git@gitea.test:${found.owner}/${found.name}.git`,
        created_at: '2026-12-10T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
      },
    };
  };

  const server = Effect.acquireRelease(
    Effect.callback<Server>((resume) => {
      const http = createServer((request, response) => {
        let text = '';
        request.on('data', (chunk) => {
          text += String(chunk);
        });
        request.on('end', () => {
          const method = request.method ?? '';
          const url = new URL(request.url ?? '', 'http://gitea.test');
          sent.push(`${method} ${url.pathname}`);

          const reply =
            request.headers.authorization === `token ${TOKEN}`
              ? answer(
                  method,
                  url,
                  Option.getOrElse(Schema.decodeOption(Body)(text), () => ({})),
                )
              : failed(401, 'invalid token');

          const headers = { 'content-type': 'application/json' };

          response.writeHead(
            reply.status,
            reply.location === undefined
              ? headers
              : { ...headers, location: reply.location },
          );
          response.end(
            reply.json === undefined
              ? undefined
              : Option.getOrUndefined(Schema.encodeOption(Json)(reply.json)),
          );
        });
      });

      http.listen(0, '127.0.0.1', () => resume(Effect.succeed(http)));
    }),
    (http) =>
      Effect.callback<void>((resume) => {
        http.close(() => resume(Effect.void));
        http.closeAllConnections();
      }),
  );

  return { repo, rename, sent, server };
};

type Fake = ReturnType<typeof makeGitea>;

/** A stack's deploys to the fake, sharing one state. */
const deployer = (fake: Fake) =>
  Effect.gen(function* () {
    const address = (yield* fake.server).address();
    const port = Predicate.hasProperty(address, 'port') ? address.port : 0;

    const services = yield* Layer.build(
      Layer.mergeAll(
        inMemoryState(),
        layerNonInteractive(),
        Layer.succeed(AuthProviders, {}),
      ),
    );

    return <A, E extends Config.ConfigError>(
      program: Effect.Effect<A, E, Gitea.Providers>,
      token = TOKEN,
    ) =>
      Deploy.deploy({
        stage: 'prod',
        stack: makeStack({
          name: 'test',
          providers: Gitea.providers(),
          state: Layer.succeedContext(services),
          // Only these: a GITEA_URL in the shell is a real instance.
          secrets: [
            ConfigProvider.layer(
              ConfigProvider.fromEnv({
                env: {
                  GITEA_URL: `http://127.0.0.1:${port}/`,
                  GITEA_TOKEN: token,
                },
              }),
            ),
            Secrets.ProcessEnv({ disabled: true }),
          ],
        })(program),
      }).pipe(provideFreshArtifactStore, Effect.provide(services));
  });

const writes = ({ sent }: Fake) =>
  Arr.filter(sent, (request) => !Str.startsWith('GET ')(request));

const API = { owner: 'acme', repository: 'api' };

const TOKEN_SECRET = {
  ...API,
  name: 'DEPLOY_TOKEN',
  value: Redacted.make('one'),
};

describe('Gitea.Secret', () => {
  it.live('writes the value, and again only when it changes', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      const output = yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      assert.deepStrictEqual({ ...output }, { ...API, name: 'DEPLOY_TOKEN' });
      assert.deepStrictEqual([...api.secrets], [['DEPLOY_TOKEN', 'one']]);

      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      assert.lengthOf(writes(fake), 1);

      yield* deploy(
        Gitea.Secret('Token', {
          ...TOKEN_SECRET,
          value: Redacted.make('two'),
        }),
      );
      assert.deepStrictEqual([...api.secrets], [['DEPLOY_TOKEN', 'two']]);
    }).pipe(Effect.scoped),
  );

  it.live('is deleted when the stack drops it', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      yield* deploy(Effect.succeed({}));
      assert.strictEqual(api.secrets.size, 0);
    }).pipe(Effect.scoped),
  );

  it.live('refuses one it did not make, on any page, until adopted', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');

      for (const name of ['A', 'B', 'C', 'DEPLOY_TOKEN']) {
        api.secrets.set(name, 'by hand');
      }

      const deploy = yield* deployer(fake);

      const refused = yield* deploy(Gitea.Secret('Token', TOKEN_SECRET)).pipe(
        Effect.exit,
      );

      assert.isTrue(Exit.isFailure(refused));
      assert.include(String(refused), '--adopt');
      assert.lengthOf(writes(fake), 0);

      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET).pipe(adopt(true)));
      assert.strictEqual(api.secrets.get('DEPLOY_TOKEN'), 'one');
    }).pipe(Effect.scoped),
  );

  it.live('moves to another name or repository', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const web = fake.repo('acme', 'web');
      const deploy = yield* deployer(fake);
      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      yield* deploy(Gitea.Secret('Token', { ...TOKEN_SECRET, name: 'OTHER' }));
      assert.deepStrictEqual([...api.secrets], [['OTHER', 'one']]);
      yield* deploy(
        Gitea.Secret('Token', {
          ...TOKEN_SECRET,
          name: 'OTHER',
          repository: 'web',
        }),
      );
      assert.strictEqual(api.secrets.size, 0);
      assert.deepStrictEqual([...web.secrets], [['OTHER', 'one']]);
    }).pipe(Effect.scoped),
  );

  it.live('survives a change of case, which Gitea ignores', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      yield* deploy(
        Gitea.Secret('Token', {
          ...TOKEN_SECRET,
          owner: 'Acme',
          repository: 'API',
          name: 'deploy_token',
        }),
      );
      assert.deepStrictEqual([...api.secrets], [['DEPLOY_TOKEN', 'one']]);
    }).pipe(Effect.scoped),
  );

  it.live('survives its repository being renamed', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      yield* deploy(Gitea.Secret('Token', TOKEN_SECRET));
      fake.rename(api, 'backend');
      yield* deploy(
        Gitea.Secret('Token', {
          ...TOKEN_SECRET,
          repository: 'backend',
        }).pipe(adopt(true)),
      );
      assert.deepStrictEqual([...api.secrets], [['DEPLOY_TOKEN', 'one']]);
    }).pipe(Effect.scoped),
  );

  it.live("fails with Gitea's reason for a name it reserves", () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);

      const exit = yield* deploy(
        Gitea.Secret('Token', { ...TOKEN_SECRET, name: 'GITEA_DEPLOY' }),
      ).pipe(Effect.exit);

      assert.include(String(exit), 'name is reserved');
    }).pipe(Effect.scoped),
  );
});

describe('Gitea.Variable', () => {
  const STAGE = { ...API, name: 'DEPLOY_STAGE', value: 'prod' };

  it.live('is created, changed in place and deleted', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      const output = yield* deploy(Gitea.Variable('Stage', STAGE));
      assert.deepStrictEqual({ ...output }, STAGE);
      yield* deploy(Gitea.Variable('Stage', { ...STAGE, value: 'dev' }));
      assert.deepStrictEqual([...api.variables], [['DEPLOY_STAGE', 'dev']]);
      yield* deploy(Effect.succeed({}));
      assert.strictEqual(api.variables.size, 0);
      const path = '/api/v1/repos/acme/api/actions/variables/DEPLOY_STAGE';
      assert.deepStrictEqual(writes(fake), [
        `POST ${path}`,
        `PUT ${path}`,
        `DELETE ${path}`,
      ]);
    }).pipe(Effect.scoped),
  );

  it.live('refuses one it did not make until adopted', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      api.variables.set('DEPLOY_STAGE', 'by hand');
      const deploy = yield* deployer(fake);

      const refused = yield* deploy(Gitea.Variable('Stage', STAGE)).pipe(
        Effect.exit,
      );

      assert.include(String(refused), '--adopt');
      yield* deploy(Gitea.Variable('Stage', STAGE).pipe(adopt(true)));
      assert.deepStrictEqual([...api.variables], [['DEPLOY_STAGE', 'prod']]);
    }).pipe(Effect.scoped),
  );

  it.live('survives its repository being renamed', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);
      yield* deploy(Gitea.Variable('Stage', STAGE));
      fake.rename(api, 'backend');
      yield* deploy(
        Gitea.Variable('Stage', { ...STAGE, repository: 'backend' }).pipe(
          adopt(true),
        ),
      );
      assert.deepStrictEqual([...api.variables], [['DEPLOY_STAGE', 'prod']]);
    }).pipe(Effect.scoped),
  );
});

describe('Gitea.Secrets and Gitea.Variables', () => {
  it.live('make one resource per entry, from plain and lazy values', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);

      const entries = (secrets: Gitea.SecretsProps['secrets']) =>
        Effect.gen(function* () {
          const stage = yield* Gitea.Variable('Stage', {
            ...API,
            name: 'STAGE',
            value: 'prod',
          });

          yield* Gitea.Variables({ ...API, variables: { COPY: stage.value } });
          yield* Gitea.Secrets({
            ...API,
            secrets: { ...secrets, FROM_OUTPUT: stage.value },
          });

          return {};
        });

      yield* deploy(
        entries({
          PLAIN: 'plain',
          REDACTED: Redacted.make('redacted'),
          FROM_CONFIG: Config.succeed('config'),
        }),
      );
      assert.deepStrictEqual(Rec.fromEntries(api.secrets), {
        PLAIN: 'plain',
        REDACTED: 'redacted',
        FROM_CONFIG: 'config',
        FROM_OUTPUT: 'prod',
      });
      assert.deepStrictEqual(Rec.fromEntries(api.variables), {
        STAGE: 'prod',
        COPY: 'prod',
      });

      yield* deploy(entries({ PLAIN: 'plain' }));
      assert.deepStrictEqual(Arr.sort([...api.secrets.keys()], Order.String), [
        'FROM_OUTPUT',
        'PLAIN',
      ]);
    }).pipe(Effect.scoped),
  );
});

describe('Gitea.providers', () => {
  it.live('fails a deploy whose token Gitea refuses', () =>
    Effect.gen(function* () {
      const fake = makeGitea();
      const api = fake.repo('acme', 'api');
      const deploy = yield* deployer(fake);

      const exit = yield* Effect.exit(
        deploy(Gitea.Secret('Token', TOKEN_SECRET), 'wrong'),
      );

      assert.include(String(exit), 'invalid token');
      assert.strictEqual(api.secrets.size, 0);
    }).pipe(Effect.scoped),
  );
});
