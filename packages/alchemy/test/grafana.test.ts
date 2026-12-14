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
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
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

/** A Grafana container, removed with the scope; its URL and an Admin token. */
const grafana = Effect.gen(function* () {
  const id = yield* docker(
    'run',
    '-d',
    '--rm',
    '-e',
    `GF_SECURITY_ADMIN_PASSWORD=${ADMIN_PASSWORD}`,
    '-p',
    '127.0.0.1::3000',
    IMAGE,
  ).pipe(Effect.map(Str.trim));
  yield* Effect.addFinalizer(() => docker('rm', '-f', id).pipe(Effect.ignore));
  const mapped = yield* docker('port', id, '3000').pipe(Effect.map(Str.trim));
  const url = `http://${Str.split(mapped, '\n')[0] ?? ''}`;

  const admin = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(HttpClientRequest.basicAuth('admin', ADMIN_PASSWORD)),
    HttpClient.filterStatusOk,
  );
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

/** Deploys of one stack to `url`, sharing one state. */
const deployer = Effect.fn(function* (url: string, token: string) {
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
        providers: Grafana.providers(),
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
