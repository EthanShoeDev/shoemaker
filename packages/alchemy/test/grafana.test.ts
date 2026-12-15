import { NodeServices } from '@effect/platform-node';
import { assert, describe, expect, it } from '@effect/vitest';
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
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';
import * as GrafanaApi from 'shoemaker-alchemy/distilled-grafana';
import * as Grafana from 'shoemaker-alchemy/grafana';

// Grafana 13.4 in Docker, deployed to by alchemy's own engine through the
// public `providers()`. What matters most is what a deploy does NOT do: one
// that finds Grafana already as declared must write nothing, which the
// objects' resourceVersions show, since every write moves one.

const IMAGE = 'grafana/grafana:13.4.0';
const ADMIN_PASSWORD = 'admin-sentinel';
const NS = 'default';

const docker = (...args: ReadonlyArray<string>) =>
  Effect.flatMap(ChildProcessSpawner.ChildProcessSpawner, (spawner) =>
    spawner.string(ChildProcess.make('docker', args)),
  );

const dockerAvailable = await Effect.runPromise(
  docker('info').pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
    Effect.provide(NodeServices.layer),
  ),
);

const TokenResponse = Schema.Struct({ key: Schema.String });
const AccountResponse = Schema.Struct({ id: Schema.Finite });

/** Grafana's own login, for what a service account token can't do. */
const asAdmin = Effect.map(HttpClient.HttpClient, (client) =>
  client.pipe(
    HttpClient.mapRequest(HttpClientRequest.basicAuth('admin', ADMIN_PASSWORD)),
  ),
);

/**
 * A Grafana container, removed with the scope; its URL and an Admin token.
 * `options` are more `docker run` options, such as feature toggles.
 */
const grafanaWith = Effect.fn(function* (options: ReadonlyArray<string>) {
  const id = yield* docker(
    'run',
    '-d',
    '--rm',
    '-e',
    `GF_SECURITY_ADMIN_PASSWORD=${ADMIN_PASSWORD}`,
    ...options,
    '-p',
    '127.0.0.1::3000',
    IMAGE,
  ).pipe(Effect.map(Str.trim));
  yield* Effect.addFinalizer(() => docker('rm', '-f', id).pipe(Effect.ignore));
  const mapped = yield* docker('port', id, '3000').pipe(Effect.map(Str.trim));
  const url = `http://${Str.split(mapped, '\n')[0] ?? ''}`;

  const admin = (yield* asAdmin).pipe(HttpClient.filterStatusOk);
  yield* admin
    .get(`${url}/api/health`)
    .pipe(Effect.retry({ schedule: Schedule.spaced('1 second'), times: 120 }));
  const post = (path: string, body: unknown) =>
    admin
      .execute(
        HttpClientRequest.post(`${url}${path}`).pipe(
          HttpClientRequest.bodyJsonUnsafe(body),
        ),
      )
      .pipe(Effect.flatMap((response) => response.json));
  const account = yield* post('/api/serviceaccounts', {
    name: 'alchemy',
    role: 'Admin',
  }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(AccountResponse)));
  const token = yield* post(`/api/serviceaccounts/${account.id}/tokens`, {
    name: 'alchemy',
  }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(TokenResponse)));
  return { url, token: token.key };
});

const grafana = grafanaWith([]);

/** Deploys of one stack to `url`, sharing one state. */
const deployer = Effect.fn(function* (
  url: string,
  token: string,
  options: Grafana.ProvidersOptions = {},
) {
  const services = yield* Layer.build(
    Layer.mergeAll(
      inMemoryState(),
      layerNonInteractive(),
      Layer.succeed(AuthProviders, {}),
    ),
  );
  return <A, E extends Config.ConfigError>(
    program: Effect.Effect<A, E, Grafana.Providers>,
  ) =>
    Deploy.deploy({
      stage: 'prod',
      stack: makeStack({
        name: 'test',
        providers: Grafana.providers(options),
        state: Layer.succeedContext(services),
        // Only these: a GRAFANA_URL in the shell is a real instance.
        secrets: [
          ConfigProvider.layer(
            ConfigProvider.fromEnv({
              env: { GRAFANA_URL: url, GRAFANA_TOKEN: token },
            }),
          ),
          Secrets.ProcessEnv({ disabled: true }),
        ],
      })(program),
    }).pipe(provideFreshArtifactStore, Effect.provide(services));
});

const dashboardSpec = (title: string) => ({
  title,
  annotations: [],
  cursorSync: 'Off' as const,
  elements: {
    requests: {
      kind: 'Panel' as const,
      spec: {
        id: 1,
        title: 'Requests',
        description: '',
        links: [],
        data: {
          kind: 'QueryGroup' as const,
          spec: { queries: [], transformations: [], queryOptions: {} },
        },
        vizConfig: {
          kind: 'VizConfig' as const,
          group: 'timeseries',
          version: '',
          spec: { options: {}, fieldConfig: { defaults: {}, overrides: [] } },
        },
      },
    },
  },
  layout: {
    kind: 'GridLayout' as const,
    spec: {
      items: [
        {
          kind: 'GridLayoutItem' as const,
          spec: {
            x: 0,
            y: 0,
            width: 12,
            height: 8,
            element: { kind: 'ElementReference' as const, name: 'requests' },
          },
        },
      ],
    },
  },
  links: [],
  preload: false,
  tags: ['test'],
  timeSettings: {
    from: 'now-6h',
    to: 'now',
    autoRefresh: '',
    autoRefreshIntervals: ['30s', '1m'],
    hideTimepicker: false,
    fiscalYearStartMonth: 0,
  },
  variables: [],
});

const ruleSpec = {
  title: 'Always firing',
  trigger: { interval: '1m' },
  noDataState: 'NoData',
  execErrState: 'Error',
  for: '5m',
  labels: { severity: 'critical' },
  expressions: {
    A: {
      model: {
        refId: 'A',
        type: 'math',
        expression: '1 > 0',
        datasource: { type: '__expr__', uid: '__expr__' },
      },
      relativeTimeRange: { from: '10m', to: '0s' },
      source: true,
    },
  },
} as const;

const stackOf = (options: {
  readonly dashboardTitle: string;
  readonly webhook: string;
  readonly withDashboard: boolean;
}) =>
  Effect.gen(function* () {
    const folder = yield* Grafana.Folder('Folder', {
      uid: 'services',
      title: 'Services',
    });
    if (options.withDashboard) {
      yield* Grafana.Dashboard('Dashboard', {
        uid: 'overview',
        folderUid: folder.uid,
        spec: dashboardSpec(options.dashboardTitle),
      });
    }
    yield* Grafana.AlertRule('Rule', {
      uid: 'always-firing',
      folderUid: folder.uid,
      spec: ruleSpec,
    });
    const contact = yield* Grafana.ContactPoint('Contact', {
      uid: 'on-call',
      title: 'On call',
      integrations: [
        {
          type: 'slack',
          settings: Redacted.make({
            url: options.webhook,
            title: '{{ .CommonLabels.alertname }}',
          }),
        },
      ],
    });
    return yield* Grafana.NotificationPolicy('Routing', {
      spec: {
        defaults: {
          receiver: contact.title,
          group_by: ['grafana_folder', 'alertname'],
        },
        routes: [
          {
            receiver: contact.title,
            matchers: [{ label: 'severity', type: '=', value: 'critical' }],
            continue: false,
          },
        ],
      },
    });
  });

/** Every object's resourceVersion: what moves when Grafana is written. */
const versions = Effect.gen(function* () {
  const folder = yield* GrafanaApi.Services.folder.getFolder({
    namespace: NS,
    name: 'services',
  });
  const dashboard = yield* GrafanaApi.Services.dashboard
    .getDashboard({ namespace: NS, name: 'overview' })
    .pipe(Effect.catchTag('NotFound', () => Effect.undefined));
  const rule = yield* GrafanaApi.Services.alertingRules.getAlertRule({
    namespace: NS,
    name: 'always-firing',
  });
  const receiver = yield* GrafanaApi.Services.alertingNotifications.getReceiver(
    { namespace: NS, name: 'on-call' },
  );
  const tree = yield* GrafanaApi.Services.alertingNotifications.getRoutingTree({
    namespace: NS,
    name: Grafana.USER_DEFINED_TREE,
  });
  return {
    folder: folder.metadata.resourceVersion,
    dashboard: dashboard?.metadata.resourceVersion,
    dashboardTitle: dashboard?.spec.title,
    rule: rule.metadata.resourceVersion,
    receiver: receiver.metadata.resourceVersion,
    tree: tree.metadata.resourceVersion,
  };
});

describe.skipIf(!dockerAvailable)('Grafana, with Docker', () => {
  it.live(
    'creates, adopts without rewriting, writes changes, and deletes what is removed',
    () =>
      Effect.gen(function* () {
        const { url, token } = yield* grafana;
        const api = Layer.mergeAll(
          FetchHttpClient.layer,
          GrafanaApi.fromApiKey({
            apiKey: Redacted.make(token),
            apiBaseUrl: url,
          }),
        );
        const deploy = yield* deployer(url, token);

        yield* deploy(
          stackOf({
            dashboardTitle: 'Overview',
            webhook: 'https://hooks.slack.test/one',
            withDashboard: true,
          }),
        );
        const created = yield* versions.pipe(Effect.provide(api));
        expect(created.dashboardTitle).toBe('Overview');

        // A stack with no state of its own, adopting the same declaration,
        // writes nothing: what Grafana fills in (query defaults, receiver
        // fields, its durations) isn't drift.
        const adopter = yield* deployer(url, token);
        yield* adopter(
          stackOf({
            dashboardTitle: 'Overview',
            webhook: 'https://hooks.slack.test/one',
            withDashboard: true,
          }).pipe(adopt(true)),
        );
        const adopted = yield* versions.pipe(Effect.provide(api));
        expect(adopted).toEqual(created);

        // A new title and a rotated webhook reach Grafana. The webhook is a
        // secure field Grafana never returns: only the digest of the
        // declaration shows it changed.
        yield* deploy(
          stackOf({
            dashboardTitle: 'Service overview',
            webhook: 'https://hooks.slack.test/two',
            withDashboard: true,
          }),
        );
        const changed = yield* versions.pipe(Effect.provide(api));
        expect(changed.dashboardTitle).toBe('Service overview');
        expect(changed.dashboard).not.toBe(created.dashboard);
        expect(changed.receiver).not.toBe(created.receiver);
        expect({
          folder: changed.folder,
          rule: changed.rule,
          tree: changed.tree,
        }).toEqual({
          folder: created.folder,
          rule: created.rule,
          tree: created.tree,
        });

        // Removed from the stack, the dashboard is deleted.
        yield* deploy(
          stackOf({
            dashboardTitle: 'Service overview',
            webhook: 'https://hooks.slack.test/two',
            withDashboard: false,
          }),
        );
        const removed = yield* versions.pipe(Effect.provide(api));
        expect(removed.dashboard).toBeUndefined();
      }).pipe(
        Effect.scoped,
        Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
      ),
    { timeout: 300_000 },
  );

  it.live(
    'refuses a dashboard it did not make until adopted',
    () =>
      Effect.gen(function* () {
        const { url, token } = yield* grafana;
        const spec = dashboardSpec('Made by hand');
        yield* GrafanaApi.Services.dashboard
          .createDashboard({
            namespace: NS,
            metadata: { name: 'by-hand' },
            spec,
            status: {},
          })
          .pipe(
            Effect.provide(
              GrafanaApi.fromApiKey({
                apiKey: Redacted.make(token),
                apiBaseUrl: url,
              }),
            ),
          );
        const deploy = yield* deployer(url, token);
        const declared = Grafana.Dashboard('Dashboard', {
          uid: 'by-hand',
          spec,
        });

        const refused = yield* deploy(declared).pipe(Effect.exit);
        assert.isTrue(Exit.isFailure(refused));
        assert.include(String(refused), '--adopt');

        yield* deploy(declared.pipe(adopt(true)));
      }).pipe(
        Effect.scoped,
        Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
      ),
    { timeout: 300_000 },
  );
});

// Grafana 13.4 serves `<plugin>.datasource.grafana.app` only with this toggle.
const DATA_SOURCE_API = [
  '-e',
  'GF_FEATURE_TOGGLES_datasource.useNewCRUDAPIs=true',
];

const PROMETHEUS_IMAGE = 'python:3.13-alpine';

// Answers every request as Prometheus would a query, printing the decoded
// basic-auth credentials it carried, one line each.
const PROMETHEUS_SCRIPT = `
import base64, http.server
class Handler(http.server.BaseHTTPRequestHandler):
    def reply(self):
        auth = self.headers.get("Authorization", "")
        print(base64.b64decode(auth[6:]).decode() if auth.startswith("Basic ") else "-", flush=True)
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        body = b'{"status":"success","data":{"resultType":"scalar","result":[0,"2"]}}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    do_GET = do_POST = reply
    def log_message(self, *args):
        pass
http.server.ThreadingHTTPServer(("", 9090), Handler).serve_forever()
`;

/**
 * A Docker network for Grafana and a stand-in Prometheus on it, at
 * `http://prometheus:9090`, both removed with the scope. Nothing listens on
 * the host. `credentials` is what Grafana's requests to it carried.
 */
const prometheus = Effect.gen(function* () {
  const network = yield* docker(
    'network',
    'create',
    `grafana-test-${crypto.randomUUID()}`,
  ).pipe(Effect.map(Str.trim));
  yield* Effect.addFinalizer(() =>
    docker('network', 'rm', network).pipe(Effect.ignore),
  );
  const id = yield* docker(
    'run',
    '-d',
    '--rm',
    '--network',
    network,
    '--network-alias',
    'prometheus',
    PROMETHEUS_IMAGE,
    'python',
    '-c',
    PROMETHEUS_SCRIPT,
  ).pipe(Effect.map(Str.trim));
  yield* Effect.addFinalizer(() => docker('rm', '-f', id).pipe(Effect.ignore));
  const credentials = docker('logs', id).pipe(
    Effect.map((logs) =>
      Arr.filter(Str.split(Str.trim(logs), '\n'), Str.isNonEmpty),
    ),
  );
  return {
    url: 'http://prometheus:9090',
    network: ['--network', network],
    credentials,
  };
});

describe.skipIf(!dockerAvailable)('Grafana data sources, with Docker', () => {
  it.live(
    'creates, adopts without rewriting, rotates and removes a secret, locks the UI out, and deletes',
    () =>
      Effect.gen(function* () {
        const backend = yield* prometheus;
        const { url, token } = yield* grafanaWith([
          ...DATA_SOURCE_API,
          ...backend.network,
        ]);
        const admin = yield* asAdmin;
        const api = Layer.mergeAll(
          FetchHttpClient.layer,
          GrafanaApi.fromApiKey({
            apiKey: Redacted.make(token),
            apiBaseUrl: url,
          }),
        );
        const where = {
          group: Grafana.dataSourceGroup('prometheus'),
          namespace: NS,
          name: 'mimir',
        };
        const live = GrafanaApi.Services.dataSources
          .getDataSource(where)
          .pipe(Effect.provide(api));
        // Grafana's health check queries the data source with its secrets.
        // It reads the data source through a 5-second cache, so a change
        // shows within a few checks.
        const sends = (expected: string) =>
          Effect.gen(function* () {
            yield* admin.get(`${url}/api/datasources/uid/mimir/health`);
            const sent = yield* backend.credentials;
            return Arr.last(sent).pipe(Option.getOrUndefined);
          }).pipe(
            Effect.repeat({
              schedule: Schedule.spaced('1 second'),
              until: (sent) => sent === expected,
              times: 10,
            }),
          );
        const declare = (password: string | undefined) =>
          Grafana.DataSource('Mimir', {
            uid: 'mimir',
            type: 'prometheus',
            spec: {
              title: 'Mimir',
              url: backend.url,
              access: 'proxy',
              basicAuth: true,
              basicAuthUser: 'grafana',
              jsonData: { httpMethod: 'POST' },
            },
            ...(password === undefined
              ? {}
              : { secure: Redacted.make({ basicAuthPassword: password }) }),
          });
        const deploy = yield* deployer(url, token);

        yield* deploy(declare('one'));
        const created = yield* live;
        expect(created.spec.readOnly).toBe(true);
        expect(Rec.keys(created.secure ?? {})).toEqual(['basicAuthPassword']);
        const first = yield* sends('grafana:one');
        expect(first).toBe('grafana:one');

        // A stack with no state of its own adopts it without a write.
        const adopter = yield* deployer(url, token);
        yield* adopter(declare('one').pipe(adopt(true)));
        const adopted = yield* live;
        expect(adopted.metadata.resourceVersion).toBe(
          created.metadata.resourceVersion,
        );

        // A rotated password reaches Grafana, though it never returns one.
        yield* deploy(declare('two'));
        const rotated = yield* live;
        expect(rotated.metadata.resourceVersion).not.toBe(
          created.metadata.resourceVersion,
        );
        const second = yield* sends('grafana:two');
        expect(second).toBe('grafana:two');

        // `readOnly` keeps the UI, which writes through the classic API, out.
        const edit = yield* admin.execute(
          HttpClientRequest.put(`${url}/api/datasources/uid/mimir`).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              name: 'Mimir',
              type: 'prometheus',
              url: 'http://changed.test',
              access: 'proxy',
            }),
          ),
        );
        expect(edit.status).toBe(403);

        yield* deploy(declare(undefined));
        const removed = yield* live;
        expect(removed.secure ?? {}).toEqual({});

        yield* deploy(Effect.succeed({}));
        const gone = yield* live.pipe(Effect.flip);
        expect(gone._tag).toBe('NotFound');
      }).pipe(
        Effect.scoped,
        Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
      ),
    { timeout: 300_000 },
  );

  it.live(
    'on a Grafana without the data source API, writes through the classic one',
    () =>
      Effect.gen(function* () {
        const backend = yield* prometheus;
        const { url, token } = yield* grafanaWith(backend.network);
        const admin = yield* asAdmin;
        const live = GrafanaApi.Services.classic
          .getDataSourceByUID({ uid: 'loki' })
          .pipe(
            Effect.provide([
              FetchHttpClient.layer,
              GrafanaApi.fromApiKey({
                apiKey: Redacted.make(token),
                apiBaseUrl: url,
              }),
            ]),
          );
        const sends = (expected: string) =>
          Effect.gen(function* () {
            yield* admin.get(`${url}/api/datasources/uid/loki/health`);
            const sent = yield* backend.credentials;
            return Arr.last(sent).pipe(Option.getOrUndefined);
          }).pipe(
            Effect.repeat({
              schedule: Schedule.spaced('1 second'),
              until: (sent) => sent === expected,
              times: 10,
            }),
          );
        const declare = (password: string | undefined, readOnly?: boolean) =>
          Grafana.DataSource('Loki', {
            uid: 'loki',
            type: 'prometheus',
            spec: {
              title: 'Loki',
              url: backend.url,
              access: 'proxy',
              basicAuth: true,
              basicAuthUser: 'grafana',
              jsonData: { httpMethod: 'POST' },
              ...(readOnly === undefined ? {} : { readOnly }),
            },
            ...(password === undefined
              ? {}
              : { secure: Redacted.make({ basicAuthPassword: password }) }),
          });
        // `auto`, the default, picks the classic API where the flag is off.
        const deploy = yield* deployer(url, token);

        yield* deploy(declare('one'));
        const created = yield* live;
        expect(created.readOnly).toBe(false);
        expect(created.secureJsonFields).toEqual({ basicAuthPassword: true });
        const first = yield* sends('grafana:one');
        expect(first).toBe('grafana:one');

        const adopter = yield* deployer(url, token, { dataSources: 'classic' });
        yield* adopter(declare('one').pipe(adopt(true)));
        const adopted = yield* live;
        expect(adopted.version).toBe(created.version);

        yield* deploy(declare('two'));
        const rotated = yield* live;
        expect(rotated.version).not.toBe(created.version);
        const second = yield* sends('grafana:two');
        expect(second).toBe('grafana:two');

        const refused = yield* deploy(declare('two', true)).pipe(Effect.flip);
        expect(String(refused)).toContain('readOnly');
        const unchanged = yield* live;
        expect(unchanged.version).toBe(rotated.version);

        yield* deploy(declare(undefined));
        const cleared = yield* live;
        expect(cleared.secureJsonFields ?? {}).toEqual({});

        yield* deploy(Effect.succeed({}));
        const gone = yield* live.pipe(Effect.flip);
        expect(gone._tag).toBe('NotFound');
      }).pipe(
        Effect.scoped,
        Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
      ),
    { timeout: 300_000 },
  );

  // The API answers these with a bare 500; the SDK types them by message.
  // A service account's token, which is what the provider logs in with.
  it.live(
    'types the failures a service account meets',
    () =>
      Effect.gen(function* () {
        const { url, token } = yield* grafanaWith(DATA_SOURCE_API);
        const group = Grafana.dataSourceGroup('prometheus');
        const where = { group, namespace: NS };
        const object = {
          ...where,
          apiVersion: `${group}/v0alpha1`,
          kind: 'DataSource',
          spec: { title: 'Prometheus', jsonData: {} },
        };
        const errors = yield* Effect.gen(function* () {
          const missing = yield* GrafanaApi.Services.dataSources
            .getDataSource({ ...where, name: 'prometheus' })
            .pipe(Effect.flip);
          // Grafana 13.4's bug: when this stops failing, the classic create in
          // `Grafana.DataSource` can go.
          const refused = yield* GrafanaApi.Services.dataSources
            .createDataSource({ ...object, metadata: { name: 'prometheus' } })
            .pipe(Effect.flip);
          yield* GrafanaApi.Services.classic.addDataSource({
            uid: 'prometheus',
            name: 'Prometheus',
            type: 'prometheus',
            access: 'proxy',
          });
          const made = yield* GrafanaApi.Services.dataSources.getDataSource({
            ...where,
            name: 'prometheus',
          });
          yield* GrafanaApi.Services.dataSources.replaceDataSource({
            ...object,
            name: 'prometheus',
            metadata: made.metadata,
            spec: { title: 'Prometheus', url: 'http://p.test', jsonData: {} },
          });
          const stale = yield* GrafanaApi.Services.dataSources
            .replaceDataSource({
              ...object,
              name: 'prometheus',
              metadata: made.metadata,
            })
            .pipe(Effect.flip);
          return [missing._tag, refused._tag, stale._tag];
        }).pipe(
          Effect.provide(
            GrafanaApi.fromApiKey({
              apiKey: Redacted.make(token),
              apiBaseUrl: url,
            }),
          ),
        );
        expect(errors).toEqual([
          'NotFound',
          'ServiceAccountCreateRejected',
          'Conflict',
        ]);
      }).pipe(
        Effect.scoped,
        Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
      ),
    { timeout: 300_000 },
  );
});
