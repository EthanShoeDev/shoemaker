import { assert, describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Digest from 'effect/crypto/Digest';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';
import { fromApiKey } from 'shoemaker-alchemy/distilled-grafana';

import {
  type DataSource,
  type DataSourceApi,
  type DataSourceProps,
  DataSourceProvider,
} from '../grafana/src/index.ts';
import { lifecycleFor, providerOf } from './fake-infisical.ts';

// Grafana's two data source APIs, in memory, each as forgetful as Grafana:
// the classic PUT and the app-platform replace overwrite the whole object, so
// whatever a write leaves out is lost.

const GROUP = 'prometheus.datasource.grafana.app';
const COLLECTION = `/apis/${GROUP}/v0alpha1/namespaces/default/datasources`;

const Body = Schema.fromJsonString(Schema.JsonObject);

const StringMap = Schema.Record(Schema.String, Schema.String);

const AppObject = Schema.Struct({
  metadata: Schema.Struct({
    name: Schema.String,
    labels: Schema.optional(StringMap),
    annotations: Schema.optional(StringMap),
  }),
  spec: Schema.Record(Schema.String, Schema.Unknown),
});

type Stored = typeof AppObject.Type & { readonly resourceVersion: string };

interface Sent {
  readonly method: string;
  readonly body: Readonly<Record<string, Schema.Json>>;
}

const makeGrafana = () => {
  const classic = new Map<string, Readonly<Record<string, Schema.Json>>>();
  const app = new Map<string, Stored>();
  const sent: Array<Sent> = [];
  let version = 0;

  const classicWire = (stored: Readonly<Record<string, Schema.Json>>) => ({
    ...Rec.remove(stored, 'secureJsonData'),
    readOnly: false,
    secureJsonFields: {},
  });

  const appWire = (stored: Stored) => ({
    apiVersion: `${GROUP}/v0alpha1`,
    kind: 'DataSource',
    metadata: { ...stored.metadata, resourceVersion: stored.resourceVersion },
    spec: stored.spec,
  });

  const route = Effect.fnUntraced(function* (
    method: string,
    path: string,
    body: Readonly<Record<string, Schema.Json>>,
  ) {
    if (Str.startsWith(COLLECTION)(path)) {
      const name = Str.split(path, '/')[7];

      if (method === 'POST') {
        const object = yield* Schema.decodeUnknownEffect(AppObject)(body);
        version += 1;
        const stored = { ...object, resourceVersion: String(version) };
        app.set(object.metadata.name, stored);

        return Response.json(appWire(stored));
      }

      const live = name === undefined ? undefined : app.get(name);

      if (live === undefined) {
        return Response.json(
          {
            kind: 'Status',
            reason: 'NotFound',
            message: 'not found',
            code: 404,
          },
          { status: 404 },
        );
      }

      if (method === 'GET') return Response.json(appWire(live));
      const object = yield* Schema.decodeUnknownEffect(AppObject)(body);
      version += 1;
      const stored = { ...object, resourceVersion: String(version) };
      app.set(live.metadata.name, stored);

      return Response.json(appWire(stored));
    }

    if (method === 'POST') {
      version += 1;
      const stored = { ...body, version };
      classic.set(Predicate.isString(body.uid) ? body.uid : '', stored);

      return Response.json({
        datasource: classicWire(stored),
        id: 1,
        message: 'Datasource added',
        name: Predicate.isString(body.name) ? body.name : '',
      });
    }

    const uid = Str.split(path, '/')[4] ?? '';
    const live = classic.get(uid);

    if (live === undefined) {
      return Response.json({ message: 'not found' }, { status: 404 });
    }

    if (method === 'GET') return Response.json(classicWire(live));
    version += 1;
    const stored = { ...body, uid, version };
    classic.set(uid, stored);

    return Response.json({
      datasource: classicWire(stored),
      id: 1,
      message: 'Datasource updated',
      name: Predicate.isString(body.name) ? body.name : '',
    });
  });

  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const text = Predicate.isTagged(request.body, 'Uint8Array')
        ? new TextDecoder().decode(request.body.body)
        : '';

      const body = yield* Schema.decodeEffect(Body)(text === '' ? '{}' : text);
      sent.push({ method: request.method, body });
      const response = yield* route(request.method, url.pathname, body);

      return HttpClientResponse.fromWeb(request, response);
    }).pipe(Effect.orDie),
  );

  const layer = (api: DataSourceApi) =>
    DataSourceProvider({ api }).pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          fromApiKey({
            apiKey: Redacted.make('token'),
            apiBaseUrl: 'https://grafana.test',
          }),
          Layer.succeed(HttpClient.HttpClient, client),
          Digest.layerWebCrypto,
        ),
      ),
    );

  return { classic, app, sent, layer };
};

const writes = (sent: ReadonlyArray<Sent>) =>
  Arr.filter(sent, ({ method }) => method !== 'GET');

const provider = providerOf<DataSource>('Grafana.DataSource');

const lifecycle = lifecycleFor('Prometheus');

const PROPS: DataSourceProps = {
  uid: 'prometheus',
  type: 'prometheus',
  spec: {
    title: 'Prometheus',
    url: 'http://prometheus:9090',
    access: 'proxy',
    jsonData: {},
  },
};

const moved = (props: DataSourceProps): DataSourceProps => ({
  ...props,
  spec: { ...props.spec, url: 'http://mimir:9009/prometheus' },
});

const reconcile = (news: DataSourceProps, olds?: DataSourceProps) =>
  Effect.gen(function* () {
    const dataSources = yield* provider;

    return yield* dataSources.reconcile({
      ...lifecycle,
      news,
      olds,
      output: undefined,
    });
  });

describe('Grafana.DataSource isDefault, through the classic API', () => {
  it.live('creates it as declared, and not the default when absent', () => {
    const fake = makeGrafana();

    return Effect.gen(function* () {
      yield* reconcile(PROPS);
      yield* reconcile({ ...PROPS, uid: 'mimir', isDefault: true });
      assert.deepStrictEqual(
        Arr.map(writes(fake.sent), ({ body }) => body.isDefault),
        [false, true],
      );
    }).pipe(Effect.provide(fake.layer('classic')));
  });

  it.live(
    "keeps Grafana's default when absent, and writes a declared one",
    () => {
      const fake = makeGrafana();

      return Effect.gen(function* () {
        yield* reconcile({ ...PROPS, isDefault: true });
        yield* reconcile(moved(PROPS), PROPS);
        assert.strictEqual(fake.classic.get('prometheus')?.isDefault, true);
        yield* reconcile({ ...moved(PROPS), isDefault: false }, PROPS);
        assert.strictEqual(fake.classic.get('prometheus')?.isDefault, false);
      }).pipe(Effect.provide(fake.layer('classic')));
    },
  );

  it.live('writes only for a declared default that differs', () => {
    const fake = makeGrafana();

    return Effect.gen(function* () {
      yield* reconcile({ ...PROPS, isDefault: true });
      yield* reconcile(PROPS, PROPS);
      yield* reconcile({ ...PROPS, isDefault: true }, PROPS);
      assert.lengthOf(writes(fake.sent), 1);
      yield* reconcile({ ...PROPS, isDefault: false }, PROPS);
      assert.lengthOf(writes(fake.sent), 2);
      assert.strictEqual(fake.classic.get('prometheus')?.isDefault, false);
    }).pipe(Effect.provide(fake.layer('classic')));
  });
});

describe('Grafana.DataSource, through the classic API', () => {
  it.live(
    'leaves out of the comparison what the classic API cannot write',
    () => {
      const fake = makeGrafana();
      const props = { ...PROPS, spec: { ...PROPS.spec, timeout: 30 } };

      return Effect.gen(function* () {
        yield* reconcile(props);
        yield* reconcile(props, props);
        assert.lengthOf(writes(fake.sent), 1);
        yield* reconcile(moved(props), props);
        assert.lengthOf(writes(fake.sent), 2);
      }).pipe(Effect.provide(fake.layer('classic')));
    },
  );
});

describe('Grafana.DataSource isDefault, through the app-platform API', () => {
  const seed = (fake: ReturnType<typeof makeGrafana>, isDefault: boolean) => {
    const internalId = { 'grafana.app/deprecatedInternalID': '7' };

    return fake.app.set('prometheus', {
      metadata: {
        name: 'prometheus',
        labels: isDefault ? { ...internalId, default: 'true' } : internalId,
        annotations: { 'grafana.app/updatedBy': 'user:1' },
      },
      spec: { ...PROPS.spec, readOnly: true },
      resourceVersion: '1',
    });
  };

  const labels = (fake: ReturnType<typeof makeGrafana>) =>
    fake.app.get('prometheus')?.metadata.labels;

  it.live('creates it with the default label only when declared', () => {
    const fake = makeGrafana();

    return Effect.gen(function* () {
      yield* reconcile(PROPS);
      yield* reconcile({ ...PROPS, uid: 'mimir', isDefault: true });
      assert.deepStrictEqual(fake.app.get('prometheus')?.metadata.labels, {});
      assert.deepStrictEqual(fake.app.get('mimir')?.metadata.labels, {
        default: 'true',
      });
    }).pipe(Effect.provide(fake.layer('app-platform')));
  });

  it.live(
    "keeps Grafana's labels and annotations, the default with them",
    () => {
      const fake = makeGrafana();
      seed(fake, true);

      return Effect.gen(function* () {
        yield* reconcile(moved(PROPS), PROPS);
        assert.lengthOf(writes(fake.sent), 1);
        assert.deepStrictEqual(fake.app.get('prometheus')?.metadata, {
          name: 'prometheus',
          labels: { 'grafana.app/deprecatedInternalID': '7', default: 'true' },
          annotations: { 'grafana.app/updatedBy': 'user:1' },
        });
      }).pipe(Effect.provide(fake.layer('app-platform')));
    },
  );

  it.live('sets and unsets the default label as declared', () => {
    const fake = makeGrafana();
    seed(fake, false);

    return Effect.gen(function* () {
      yield* reconcile(PROPS, PROPS);
      assert.lengthOf(writes(fake.sent), 0);
      yield* reconcile({ ...PROPS, isDefault: true }, PROPS);
      assert.deepStrictEqual(labels(fake), {
        'grafana.app/deprecatedInternalID': '7',
        default: 'true',
      });
      yield* reconcile({ ...PROPS, isDefault: true }, PROPS);
      assert.lengthOf(writes(fake.sent), 1);
      yield* reconcile({ ...PROPS, isDefault: false }, PROPS);
      assert.deepStrictEqual(labels(fake), {
        'grafana.app/deprecatedInternalID': '7',
      });
      assert.lengthOf(writes(fake.sent), 2);
    }).pipe(Effect.provide(fake.layer('app-platform')));
  });

  it.live('is no replace: a changed default is written in place', () =>
    Effect.gen(function* () {
      const dataSources = yield* provider;

      const diff = yield* dataSources.diff({
        ...lifecycle,
        olds: PROPS,
        news: { ...PROPS, isDefault: true },
        oldBindings: [],
        newBindings: [],
        output: undefined,
      });

      assert.isUndefined(diff);
    }).pipe(Effect.provide(makeGrafana().layer('app-platform'))),
  );
});
