import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Clock from 'effect/Clock';
import * as Digest from 'effect/crypto/Digest';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import { Services } from 'shoemaker-alchemy/distilled-grafana';

import { lockedAt, subsetEqual } from './compare.ts';
import { namespace } from './credentials.ts';
import type { Providers } from './providers.ts';

const VERSION = 'v0alpha1';
const KIND = 'DataSource';

/** The API group a plugin's data sources are served in. */
export const dataSourceGroup = (type: string) =>
  `${type}.datasource.grafana.app`;

/**
 * Which of Grafana's APIs `Grafana.DataSource` writes through:
 *
 * - `app-platform`: the plugin's `<type>.datasource.grafana.app/v0alpha1`.
 *   Experimental in Grafana 13.4, served only with the
 *   `datasource.useNewCRUDAPIs` feature toggle. Can lock a data source
 *   against UI edits (`readOnly`).
 * - `classic`: `/api/datasources`, on every Grafana, Grafana Cloud included.
 *   Can't set `readOnly`, nor update a data source that has it.
 * - `auto` (the default): `app-platform` where Grafana serves the plugin's
 *   group, `classic` elsewhere.
 */
export type DataSourceApi = 'auto' | 'app-platform' | 'classic';

export interface DataSourceProps {
  /** The data source's uid: its identity, and what queries refer to it by. */
  uid: string;
  /**
   * The plugin's id: `prometheus`, `loki`, `tempo`,
   * `grafana-postgresql-datasource` and so on. A new type replaces it.
   */
  type: string;
  /**
   * Its settings: `title`, `url`, `access`, auth, and the plugin's own
   * `jsonData`. `readOnly` defaults to `true` through the `app-platform` API,
   * so the UI can't edit what the stack manages (see below), and to `false`
   * through `classic`, which can't set it.
   */
  spec: Services.dataSources.UnstructuredSpec;
  /**
   * Secure settings by key (`basicAuthPassword`, `httpHeaderValue1`,
   * `password`). Grafana keeps them write-only, and they reach Grafana and
   * nowhere else, not a plan, a log or the state.
   */
  secure?: Redacted.Redacted<Readonly<Record<string, string>>> | undefined;
  /**
   * Whether it's the org's default data source, the one Explore and a new
   * panel start on. Grafana keeps one: making this one the default unsets the
   * last. Absent, the stack leaves it as Grafana has it.
   */
  isDefault?: boolean | undefined;
}

export interface DataSourceAttributes {
  uid: string;
  type: string;
  title: string;
  /** The secure settings Grafana holds, by key. */
  secureKeys: ReadonlyArray<string>;
  /**
   * SHA-256 of the declared secure settings. Grafana never returns one, so
   * the stack compares the declaration with the last one it wrote; that's how
   * a rotated password reaches Grafana.
   */
  secureHash: string;
}

export type DataSource = Resource<
  'Grafana.DataSource',
  DataSourceProps,
  DataSourceAttributes,
  never,
  Providers
>;

/**
 * A Grafana data source, written through the API `Grafana.providers()`'s
 * `dataSources` option picks (see `DataSourceApi`).
 *
 * A data source is rewritten only when the declaration differs from what
 * Grafana holds. Grafana never returns a secure setting, so a changed secret
 * is noticed when the declared one changes. That's why `readOnly` defaults to
 * `true` where it can be set: the UI can't change a data source, its secrets
 * included, behind the stack's back, as with one provisioned from a file.
 *
 * A data source already at the uid that this stack didn't make needs
 * `--adopt`. Grafana refuses a second data source with the same title.
 *
 * ### Creating a DataSource
 * ```typescript
 * yield* Grafana.DataSource("Mimir", {
 *   uid: "mimir",
 *   type: "prometheus",
 *   spec: {
 *     title: "Mimir",
 *     url: "http://mimir:9009/prometheus",
 *     access: "proxy",
 *     basicAuth: true,
 *     basicAuthUser: "grafana",
 *     jsonData: { httpMethod: "POST" },
 *   },
 *   secure: Redacted.make({ basicAuthPassword: mimirPassword }),
 * });
 * ```
 *
 * @resource
 */
export const DataSource = Resource<DataSource>('Grafana.DataSource');

/** `readOnly: true` declared where Grafana's classic API is the one used. */
export class ReadOnlyNeedsDataSourceApi extends Schema.TaggedError<
  ReadOnlyNeedsDataSourceApi,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/grafana/src/data-source/ReadOnlyNeedsDataSourceApi', {
  uid: Schema.String,
}) {
  override get message() {
    return `Data source '${this.uid}' declares readOnly, which Grafana's classic API can't set: start Grafana with the datasource.useNewCRUDAPIs feature toggle, or drop readOnly`;
  }
}

/**
 * The spec fields both APIs report. The `app-platform` API's spec also holds
 * whatever keys the plugin type adds, which subsetEqual reads as it finds them.
 */
interface LiveSpec {
  readonly title?: string | undefined;
  readonly url?: string | undefined;
  readonly access?: string | undefined;
  readonly basicAuth?: boolean | undefined;
  readonly basicAuthUser?: string | undefined;
  readonly database?: string | undefined;
  readonly user?: string | undefined;
  readonly withCredentials?: boolean | undefined;
  readonly jsonData?: Services.classic.DataSource['jsonData'];
  readonly readOnly?: boolean | undefined;
}

/** What either API says of a data source, in the `app-platform` API's terms. */
interface Live {
  readonly type: string;
  readonly spec: LiveSpec;
  readonly secureKeys: ReadonlyArray<string>;
  readonly isDefault: boolean;
}

const Json = Schema.fromJsonString(Schema.Unknown);

const entryOrder = Order.mapInput(
  Order.String,
  ([key]: readonly [string, unknown]) => key,
);

const secretsOf = (props: DataSourceProps) =>
  props.secure === undefined ? {} : Redacted.value(props.secure);

/** Key order doesn't change it: a reordered declaration isn't a new one. */
const hashSecrets = Effect.fn(function* (props: DataSourceProps) {
  const canonical = yield* Schema.encodeEffect(Json)(
    Arr.sort(Rec.toEntries(secretsOf(props)), entryOrder),
  );

  const digest = yield* Digest.Digest;

  return yield* digest.digestHex(
    Digest.sha256,
    new TextEncoder().encode(canonical),
  );
});

const sortedKeys = <V>(record: Readonly<Record<string, V>> | undefined) =>
  record === undefined ? [] : Arr.sort(Rec.keys(record), Order.String);

/** The keys Grafana holds that the declaration dropped. */
const droppedKeys = (props: DataSourceProps, live: Option.Option<Live>) =>
  Arr.filter(
    Option.match(live, { onNone: () => [], onSome: (l) => l.secureKeys }),
    (key) => !Rec.has(secretsOf(props), key),
  );

const attributesOf = (
  uid: string,
  live: Live,
  secureHash: string,
): DataSourceAttributes => ({
  uid,
  type: live.type,
  title: Predicate.isString(live.spec.title) ? live.spec.title : '',
  secureKeys: live.secureKeys,
  secureHash,
});

/**
 * Waits for the next second, after a write. Grafana stamps a data source's
 * writes to the second, and a plugin reloads a data source's settings only
 * when that stamp changes, so a write within the same second as this one
 * would leave queries on this one's settings, old secrets included, until
 * the write after it. Assumes Grafana's clock and this one agree.
 */
const untilNextSecond = Effect.flatMap(Clock.currentTimeMillis, (now) =>
  Effect.sleep(Duration.millis(1000 - (now % 1000))),
);

const afterWrite = <A, E, R>(write: Effect.Effect<A, E, R>) =>
  Effect.tap(write, () => untilNextSecond);

// --- classic: /api/datasources ---------------------------------------------

const fromClassic = (live: Services.classic.DataSource): Live => ({
  type: live.type ?? '',
  spec: {
    title: live.name,
    url: live.url,
    access: live.access,
    basicAuth: live.basicAuth,
    basicAuthUser: live.basicAuthUser,
    database: live.database,
    user: live.user,
    withCredentials: live.withCredentials,
    jsonData: live.jsonData,
    readOnly: live.readOnly,
  },
  secureKeys: sortedKeys(
    Rec.filter(live.secureJsonFields ?? {}, (set) => set === true),
  ),
  isDefault: live.isDefault ?? false,
});

/** The settings in the classic API's terms, which have no `readOnly`. */
const classicSettings = (props: DataSourceProps) => ({
  uid: props.uid,
  type: props.type,
  name: props.spec.title,
  url: props.spec.url,
  access: props.spec.access,
  basicAuth: props.spec.basicAuth,
  basicAuthUser: props.spec.basicAuthUser,
  database: props.spec.database,
  user: props.spec.user,
  withCredentials: props.spec.withCredentials,
  jsonData: props.spec.jsonData,
});

/** Each declared secret, and each dropped one as `""`, which clears it. */
const classicSecrets = (props: DataSourceProps, live: Option.Option<Live>) => ({
  ...Rec.fromEntries(
    Arr.map(droppedKeys(props, live), (key) => [key, ''] as const),
  ),
  ...secretsOf(props),
});

const refuseReadOnly = (props: DataSourceProps) =>
  props.spec.readOnly === true
    ? Effect.fail(ReadOnlyNeedsDataSourceApi.make({ uid: props.uid }))
    : Effect.void;

const classic = {
  find: (uid: string) =>
    Services.classic.getDataSourceByUID({ uid }).pipe(
      Effect.map((live) => Option.some(fromClassic(live))),
      Effect.catchTag('NotFound', () => Effect.succeedNone),
    ),
  create: (props: DataSourceProps) =>
    refuseReadOnly(props).pipe(
      Effect.andThen(
        Services.classic.addDataSource({
          ...classicSettings(props),
          isDefault: props.isDefault ?? false,
          secureJsonData: classicSecrets(props, Option.none()),
        }),
      ),
      Effect.map((written) => fromClassic(written.datasource)),
      afterWrite,
    ),
  /** `secrets` false leaves Grafana's secrets as they are. */
  update: (props: DataSourceProps, secrets: boolean) =>
    Effect.gen(function* () {
      yield* refuseReadOnly(props);

      const live = yield* Services.classic.getDataSourceByUID({
        uid: props.uid,
      });

      const request: Services.classic.UpdateDataSourceByUIDRequest = {
        ...classicSettings(props),
        // A full replace: left out, Grafana would unset it.
        isDefault: props.isDefault ?? live.isDefault ?? false,
        // The optimistic lock: Grafana refuses an older version with a 409.
        version: live.version,
      };

      if (secrets) {
        request.secureJsonData = classicSecrets(
          props,
          Option.some(fromClassic(live)),
        );
      }

      const written = yield* Services.classic.updateDataSourceByUID(request);

      return fromClassic(written.datasource);
    }).pipe(afterWrite),
  delete: (uid: string) =>
    Services.classic
      .deleteDataSourceByUID({ uid })
      .pipe(Effect.catchTag('NotFound', () => Effect.void)),
};

// --- app-platform: <type>.datasource.grafana.app/v0alpha1 ------------------

/** The label that marks the org's default data source on this API. */
const DEFAULT_LABEL = 'default';

const labelledDefault = (
  labels: Services.dataSources.ObjectMetaLabelsMap | undefined,
) => labels?.[DEFAULT_LABEL] === 'true';

const fromAppPlatform = (
  type: string,
  live: Services.dataSources.DataSource,
): Live => ({
  type,
  spec: live.spec,
  secureKeys: sortedKeys(live.secure),
  isDefault: labelledDefault(live.metadata.labels),
});

/**
 * Grafana's own labels, kept, with the default label as declared, or as
 * Grafana has it when the declaration doesn't say.
 */
const appPlatformLabels = (
  props: DataSourceProps,
  live: Services.dataSources.ObjectMetaLabelsMap = {},
) => {
  const others = Rec.remove(live, DEFAULT_LABEL);

  return (props.isDefault ?? labelledDefault(live))
    ? { ...others, [DEFAULT_LABEL]: 'true' }
    : others;
};

const appPlatformSpec = (props: DataSourceProps) => ({
  ...props.spec,
  readOnly: props.spec.readOnly ?? true,
});

/** Each declared secret as a new value, and each dropped one as removed. */
const appPlatformSecrets = (
  props: DataSourceProps,
  live: Option.Option<Live>,
) => ({
  ...Rec.map(secretsOf(props), (value) => ({ create: value })),
  ...Rec.fromEntries(
    Arr.map(droppedKeys(props, live), (key) => [key, { remove: true }]),
  ),
});

const getAppPlatform = Effect.fn(function* (uid: string, type: string) {
  const ns = yield* namespace;

  return yield* Services.dataSources.getDataSource({
    group: dataSourceGroup(type),
    namespace: ns,
    name: uid,
  });
});

const replaceAppPlatform = Effect.fn(function* (
  props: DataSourceProps,
  secrets: boolean,
) {
  const ns = yield* namespace;
  const group = dataSourceGroup(props.type);
  const live = yield* getAppPlatform(props.uid, props.type);

  const request: Services.dataSources.ReplaceDataSourceRequest = {
    group,
    namespace: ns,
    name: props.uid,
    apiVersion: `${group}/${VERSION}`,
    kind: KIND,
    // A replace drops what it leaves out of the metadata, so it carries
    // Grafana's labels and annotations.
    metadata: {
      name: props.uid,
      labels: appPlatformLabels(props, live.metadata.labels),
      annotations: live.metadata.annotations,
      ...lockedAt(live.metadata.resourceVersion),
    },
    spec: appPlatformSpec(props),
  };

  // Left out, Grafana keeps the secrets it has.
  if (secrets) {
    request.secure = appPlatformSecrets(
      props,
      Option.some(fromAppPlatform(props.type, live)),
    );
  }

  const written = yield* Services.dataSources.replaceDataSource(request);

  return fromAppPlatform(props.type, written);
});

const createAppPlatform = Effect.fn(function* (props: DataSourceProps) {
  const ns = yield* namespace;
  const group = dataSourceGroup(props.type);

  return yield* Services.dataSources
    .createDataSource({
      group,
      namespace: ns,
      apiVersion: `${group}/${VERSION}`,
      kind: KIND,
      metadata: { name: props.uid, labels: appPlatformLabels(props) },
      spec: appPlatformSpec(props),
      secure: appPlatformSecrets(props, Option.none()),
    })
    .pipe(
      Effect.map((written) => fromAppPlatform(props.type, written)),
      afterWrite,
      // Grafana 13.4 refuses a service account this create (see
      // `ServiceAccountCreateRejected`): the classic API makes it, secrets
      // included, and a replace adds the `readOnly` it can't set.
      Effect.catchTag('ServiceAccountCreateRejected', () =>
        classic
          .create({ ...props, spec: { ...props.spec, readOnly: false } })
          .pipe(Effect.andThen(replaceAppPlatform(props, false)), afterWrite),
      ),
    );
});

const appPlatform = {
  find: (uid: string, type: string) =>
    getAppPlatform(uid, type).pipe(
      Effect.map((live) => Option.some(fromAppPlatform(type, live))),
      Effect.catchTag('NotFound', () => Effect.succeedNone),
    ),
  create: createAppPlatform,
  /** `secrets` false leaves Grafana's secrets as they are. */
  update: (props: DataSourceProps, secrets: boolean) =>
    replaceAppPlatform(props, secrets).pipe(afterWrite),
  delete: (uid: string, type: string) =>
    Effect.gen(function* () {
      const ns = yield* namespace;
      yield* Services.dataSources
        .deleteDataSource({
          group: dataSourceGroup(type),
          namespace: ns,
          name: uid,
        })
        .pipe(Effect.catchTag('NotFound', () => Effect.void));
    }),
};

/**
 * Whether Grafana serves the plugin's data source API: a list of a group it
 * doesn't serve is a 404, and of one it does never is.
 */
const servesAppPlatform = Effect.fn(function* (type: string) {
  const ns = yield* namespace;

  return yield* Services.dataSources
    .listDataSource({ group: dataSourceGroup(type), namespace: ns, limit: 1 })
    .pipe(
      Effect.as(true),
      Effect.catchTag('NotFound', () => Effect.succeed(false)),
    );
});

const useAppPlatform = (choice: DataSourceApi, type: string) =>
  choice === 'auto'
    ? servesAppPlatform(type)
    : Effect.succeed(choice === 'app-platform');

export interface DataSourceProviderOptions {
  /** Which of Grafana's APIs to write through. `auto` when absent. */
  api?: DataSourceApi | undefined;
}

export const DataSourceProvider = (options: DataSourceProviderOptions = {}) => {
  const choice = options.api ?? 'auto';

  const find = Effect.fn(function* (uid: string, type: string) {
    return (yield* useAppPlatform(choice, type))
      ? yield* appPlatform.find(uid, type)
      : yield* classic.find(uid);
  });

  return Provider.succeed(DataSource, {
    stables: ['uid', 'type'],
    // No `list`: each plugin serves its data sources in its own group, so
    // there's no one call that lists them all.
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* find(olds.uid, olds.type);

      if (Option.isNone(live)) return undefined;
      // The digest is of the declaration, which Grafana can't give back.
      const hash = yield* hashSecrets(olds);
      const attributes = attributesOf(olds.uid, live.value, hash);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<DataSourceProps>(news) ||
        (news.uid === olds.uid && news.type === olds.type)
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news, output }) {
      const onAppPlatform = yield* useAppPlatform(choice, news.type);
      const hash = yield* hashSecrets(news);

      const found = onAppPlatform
        ? yield* appPlatform.find(news.uid, news.type)
        : yield* classic.find(news.uid);

      if (Option.isNone(found)) {
        const created = onAppPlatform
          ? yield* appPlatform.create(news)
          : yield* classic.create(news);

        return attributesOf(news.uid, created, hash);
      }

      const live = found.value;

      const declared = onAppPlatform
        ? appPlatformSpec(news)
        : { ...news.spec, readOnly: news.spec.readOnly ?? false };

      const specChanged =
        live.type !== news.type ||
        !subsetEqual(declared, live.spec) ||
        (news.isDefault !== undefined && news.isDefault !== live.isDefault);

      const keysChanged =
        Arr.join(live.secureKeys, ',') !==
        Arr.join(sortedKeys(secretsOf(news)), ',');

      const hashChanged = output !== undefined && output.secureHash !== hash;

      if (!specChanged && !keysChanged && !hashChanged) {
        return attributesOf(news.uid, live, hash);
      }

      // Without a previous digest (an adopted data source) the values Grafana
      // holds are unknown, so a write the spec needs sends them too.
      const secrets = keysChanged || hashChanged || output === undefined;

      const written = onAppPlatform
        ? yield* appPlatform.update(news, secrets)
        : yield* classic.update(news, secrets);

      return attributesOf(news.uid, written, hash);
    }),
    delete: Effect.fn(function* ({ olds }) {
      if (yield* useAppPlatform(choice, olds.type)) {
        yield* appPlatform.delete(olds.uid, olds.type);
      } else {
        yield* classic.delete(olds.uid);
      }
    }),
  });
};
