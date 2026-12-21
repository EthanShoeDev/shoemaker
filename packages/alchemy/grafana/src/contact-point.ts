import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Digest from 'effect/crypto/Digest';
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
import { allPages } from './pages.ts';
import type { Providers } from './providers.ts';

const API_VERSION = 'notifications.alerting.grafana.app/v1beta1';
const KIND = 'Receiver';
const INTEGRATION_VERSION = 'v1';

export interface ContactPointIntegration {
  /** The integration type: `slack`, `email`, `webhook`, `pagerduty` and so on. */
  type: string;
  /**
   * The type's settings. Redacted, since they hold webhook URLs and tokens:
   * they reach Grafana and nowhere else, not a plan, a log or the state.
   */
  settings: Redacted.Redacted<Readonly<Record<string, Schema.Json>>>;
  /** Don't send the message that says an alert has resolved. */
  disableResolveMessage?: boolean | undefined;
}

export interface ContactPointProps {
  /** The contact point's uid: its identity, and the name in its API path. */
  uid: string;
  /** The name notification policies route to. */
  title: string;
  /** Where its notifications go: one entry per destination. */
  integrations: ReadonlyArray<ContactPointIntegration>;
}

export interface ContactPointAttributes {
  uid: string;
  title: string;
  /** Each integration's type, in order. */
  types: ReadonlyArray<string>;
  /**
   * SHA-256 of the declared settings, secrets included. Grafana never
   * returns a secure setting, so the stack compares the declaration with the
   * last one it wrote; that's how a rotated webhook URL reaches Grafana.
   * Absent where no declaration stands behind the attributes (`list`).
   */
  settingsHash: string | undefined;
}

export type ContactPoint = Resource<
  'Grafana.ContactPoint',
  ContactPointProps,
  ContactPointAttributes,
  never,
  Providers
>;

/**
 * A Grafana contact point, on `notifications.alerting.grafana.app/v1beta1`,
 * where it's a receiver: a title notification policies route to, and the
 * integrations that deliver to it.
 *
 * Grafana reports a secure setting (a Slack webhook URL, a PagerDuty key) by
 * name and never by value. A deploy notices a changed secure value only when
 * the declared one changes, so one edited in the UI stays until then.
 *
 * Grafana refuses to delete a contact point a notification policy still
 * routes to. A contact point already at the uid that this stack didn't make
 * needs `--adopt`.
 *
 * ### Creating a ContactPoint
 * ```typescript
 * yield* Grafana.ContactPoint("OnCall", {
 *   uid: "on-call",
 *   title: "On call",
 *   integrations: [
 *     {
 *       type: "slack",
 *       settings: Redacted.make({ url: slackWebhookUrl, title: "{{ .CommonLabels.alertname }}" }),
 *     },
 *   ],
 * });
 * ```
 *
 * @resource
 */
export const ContactPoint = Resource<ContactPoint>('Grafana.ContactPoint');

const Json = Schema.fromJsonString(Schema.Unknown);

/** Key order doesn't change it: a reordered declaration isn't a new one. */
const hashSettings = Effect.fn(function* (
  integrations: ReadonlyArray<ContactPointIntegration>,
) {
  const canonical = yield* Schema.encodeEffect(Json)(
    Arr.map(integrations, (integration) =>
      integration.settings.pipe(Redacted.value, Rec.toEntries, (entries) =>
        Arr.sort(entries, entryOrder),
      ),
    ),
  );

  const digest = yield* Digest.Digest;

  return yield* digest.digestHex(
    Digest.sha256,
    new TextEncoder().encode(canonical),
  );
});

const entryOrder = Order.mapInput(
  Order.String,
  ([key]: readonly [string, unknown]) => key,
);

const keysOf = <V>(value: Readonly<Record<string, V>> | undefined) =>
  value === undefined ? [] : Rec.keys(value);

const attributesOf = (
  live: Services.alertingNotifications.Receiver,
  settingsHash: string | undefined,
): ContactPointAttributes => ({
  uid: live.metadata.name ?? '',
  title: live.spec.title,
  types: Arr.map(live.spec.integrations, (integration) => integration.type),
  settingsHash,
});

/**
 * Whether Grafana holds something other than the declaration. A secure value
 * comes back only as a key in `secureFields`, so it's compared through the
 * hash; every other setting is compared by value, so a UI edit is drift.
 */
const drifted = (
  live: Services.alertingNotifications.Receiver,
  props: ContactPointProps,
  hash: string,
  previousHash: string | undefined,
) =>
  live.spec.title !== props.title ||
  live.spec.integrations.length !== props.integrations.length ||
  (previousHash !== undefined && previousHash !== hash) ||
  !Arr.every(props.integrations, (declared, index) => {
    const current = live.spec.integrations[index];

    if (current === undefined || current.type !== declared.type) return false;

    if (
      (current.disableResolveMessage ?? false) !==
      (declared.disableResolveMessage ?? false)
    ) {
      return false;
    }

    const settings = Redacted.value(declared.settings);
    const secure = keysOf(current.secureFields);
    const liveKeys = Arr.union(keysOf(current.settings), secure);

    return (
      Arr.join(Arr.sort(Rec.keys(settings), Order.String), ',') ===
        Arr.join(Arr.sort(liveKeys, Order.String), ',') &&
      Arr.every(
        Rec.toEntries(settings),
        ([key, value]) =>
          Arr.contains(secure, key) ||
          subsetEqual(
            value,
            Predicate.isObject(current.settings)
              ? current.settings[key]
              : undefined,
          ),
      )
    );
  });

const specOf = (
  props: ContactPointProps,
  live: Option.Option<Services.alertingNotifications.Receiver>,
) => ({
  title: props.title,
  integrations: Arr.map(props.integrations, (integration, index) => {
    // Keeping the live uid and version tells Grafana it's the same
    // integration rather than a new one.
    const current = Option.flatMapNullishOr(
      live,
      (receiver) => receiver.spec.integrations[index],
    );

    return {
      ...Option.match(current, {
        onNone: () => ({ version: INTEGRATION_VERSION }),
        onSome: (existing) => {
          const kept: Pick<
            Services.alertingNotifications.ReceiverIntegration,
            'uid' | 'version'
          > = { version: existing.version };

          if (existing.uid !== undefined) kept.uid = existing.uid;

          return kept;
        },
      }),
      type: integration.type,
      settings: Redacted.value(integration.settings),
      disableResolveMessage: integration.disableResolveMessage ?? false,
    };
  }),
});

const find = Effect.fn(function* (uid: string) {
  const ns = yield* namespace;

  return yield* Services.alertingNotifications
    .getReceiver({ namespace: ns, name: uid })
    .pipe(
      Effect.asSome,
      Effect.catchTag('NotFound', () => Effect.succeedNone),
    );
});

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const ContactPointProvider = () =>
  Provider.succeed(ContactPoint, {
    stables: ['uid'],
    list: Effect.fn(function* () {
      const ns = yield* namespace;

      const receivers = yield* allPages((page) =>
        Services.alertingNotifications.listReceiver({ namespace: ns, ...page }),
      );

      return Arr.map(receivers, (receiver) =>
        attributesOf(receiver, undefined),
      );
    }),
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* find(olds.uid);

      if (Option.isNone(live)) return undefined;
      // The digest is of the declaration, which Grafana can't give back.
      const hash = yield* hashSettings(olds.integrations);
      const attributes = attributesOf(live.value, hash);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<ContactPointProps>(news) || news.uid === olds.uid
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news, output }) {
      const ns = yield* namespace;
      const hash = yield* hashSettings(news.integrations);
      const live = yield* find(news.uid);

      if (Option.isNone(live)) {
        const written = yield* Services.alertingNotifications.createReceiver({
          namespace: ns,
          apiVersion: API_VERSION,
          kind: KIND,
          metadata: { name: news.uid },
          spec: specOf(news, live),
        });

        return attributesOf(written, hash);
      }

      if (!drifted(live.value, news, hash, output?.settingsHash)) {
        return attributesOf(live.value, hash);
      }

      const written = yield* Services.alertingNotifications.replaceReceiver({
        namespace: ns,
        name: news.uid,
        apiVersion: API_VERSION,
        kind: KIND,
        metadata: {
          name: news.uid,
          ...lockedAt(live.value.metadata.resourceVersion),
        },
        spec: specOf(news, live),
      });

      return attributesOf(written, hash);
    }),
    delete: Effect.fn(function* ({ olds }) {
      const ns = yield* namespace;
      yield* Services.alertingNotifications
        .deleteReceiver({ namespace: ns, name: olds.uid })
        .pipe(Effect.catchTag('NotFound', () => Effect.void));
    }),
  });
