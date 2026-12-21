import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';
import { Services } from 'shoemaker-alchemy/distilled-grafana';

import {
  FOLDER_ANNOTATION,
  folderAnnotation,
  lockedAt,
  subsetEqual,
} from './compare.ts';
import { namespace } from './credentials.ts';
import { goDuration } from './duration.ts';
import { allPages } from './pages.ts';
import type { Providers } from './providers.ts';

/** Grafana rejects a longer alert rule uid, with a 400 that doesn't name it. */
export const ALERT_RULE_UID_MAX_LENGTH = 40;

export const AlertRuleUid = Schema.String.check(
  Schema.isMaxLength(ALERT_RULE_UID_MAX_LENGTH),
).annotate({
  identifier: 'AlertRuleUid',
  description: `A Grafana alert rule uid, at most ${ALERT_RULE_UID_MAX_LENGTH} characters`,
});

const API_VERSION = 'rules.alerting.grafana.app/v1beta1';
const KIND = 'AlertRule';
const PROVENANCE_ANNOTATION = 'grafana.com/provenance';

export interface AlertRuleProps {
  /** The rule's uid: its identity. At most 40 characters. */
  uid: string;
  /** The folder the rule is filed under. Grafana requires one. */
  folderUid: string;
  /** The rule: its queries, condition, evaluation interval and labels. */
  spec: Services.alertingRules.AlertRuleSpec;
}

export interface AlertRuleAttributes {
  uid: string;
  title: string;
  folderUid: string;
  /** Whether the rule is paused, from the UI or the declaration. */
  paused: boolean;
  /**
   * What provisioned the rule, if anything did. Empty for rules this
   * resource writes, which stay editable in the UI; anything else means the
   * UI has locked the rule.
   */
  provenance: string;
}

export type AlertRule = Resource<
  'Grafana.AlertRule',
  AlertRuleProps,
  AlertRuleAttributes,
  never,
  Providers
>;

/**
 * A Grafana-managed alert rule, on `rules.alerting.grafana.app/v1beta1`.
 *
 * A rule is rewritten only when the declaration differs from what Grafana
 * holds: every write resets the rule's evaluation, so rewriting a firing rule
 * on an unrelated deploy would notify again. The rule stays editable in the
 * UI, so it can be silenced during an incident without a deploy.
 *
 * A rule already at the uid that this stack didn't make needs `--adopt`.
 *
 * ### Creating an AlertRule
 * ```typescript
 * yield* Grafana.AlertRule("HighErrorRate", {
 *   uid: "high-error-rate",
 *   folderUid: folder.uid,
 *   spec: {
 *     title: "High error rate",
 *     trigger: { interval: "1m" },
 *     noDataState: "NoData",
 *     execErrState: "Error",
 *     for: "5m",
 *     labels: { severity: "critical" },
 *     expressions: {
 *       A: {
 *         datasourceUID: "prometheus",
 *         relativeTimeRange: { from: "10m", to: "0s" },
 *         model: { expr: "sum(rate(http_requests_total{status=~\"5..\"}[5m]))" },
 *       },
 *       B: {
 *         model: { type: "threshold", expression: "A", conditions: [] },
 *         source: true,
 *       },
 *     },
 *   },
 * });
 * ```
 *
 * @resource
 */
export const AlertRule = Resource<AlertRule>('Grafana.AlertRule');

const attributesOf = (
  live: Services.alertingRules.AlertRule,
): AlertRuleAttributes => ({
  uid: live.metadata.name ?? '',
  title: live.spec.title,
  folderUid: live.metadata.annotations?.[FOLDER_ANNOTATION] ?? '',
  paused: live.spec.paused ?? false,
  provenance: live.metadata.annotations?.[PROVENANCE_ANNOTATION] ?? '',
});

/**
 * The spec with its durations as Grafana stores them, which isn't how they
 * were written (`for: "5m"` reads back `"5m0s"`), so it compares equal to
 * the live one. The evaluation interval is stored as written.
 */
const comparable = (spec: Services.alertingRules.AlertRuleSpec) => {
  const stored: Services.alertingRules.AlertRuleSpec = {
    ...spec,
    expressions: Rec.map(spec.expressions, (expression) =>
      expression?.relativeTimeRange === undefined
        ? expression
        : {
            ...expression,
            relativeTimeRange: {
              from: goDuration(expression.relativeTimeRange.from),
              to: goDuration(expression.relativeTimeRange.to),
            },
          },
    ),
  };

  if (spec.for !== undefined) stored.for = goDuration(spec.for);

  if (spec.keepFiringFor !== undefined) {
    stored.keepFiringFor = goDuration(spec.keepFiringFor);
  }

  return stored;
};

const find = Effect.fn(function* (uid: string) {
  const ns = yield* namespace;

  return yield* Services.alertingRules
    .getAlertRule({ namespace: ns, name: uid })
    .pipe(
      Effect.asSome,
      Effect.catchTag('NotFound', () => Effect.succeedNone),
    );
});

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const AlertRuleProvider = () =>
  Provider.succeed(AlertRule, {
    stables: ['uid'],
    list: Effect.fn(function* () {
      const ns = yield* namespace;

      const rules = yield* allPages((page) =>
        Services.alertingRules.listAlertRule({ namespace: ns, ...page }),
      );

      return Arr.map(rules, attributesOf);
    }),
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* find(olds.uid);

      if (Option.isNone(live)) return undefined;
      const attributes = attributesOf(live.value);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<AlertRuleProps>(news) || news.uid === olds.uid
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news }) {
      yield* Schema.decodeEffect(AlertRuleUid)(news.uid);
      const ns = yield* namespace;

      const metadata = {
        name: news.uid,
        annotations: folderAnnotation(news.folderUid),
      };

      const live = yield* find(news.uid);

      if (Option.isNone(live)) {
        const written = yield* Services.alertingRules.createAlertRule({
          namespace: ns,
          apiVersion: API_VERSION,
          kind: KIND,
          metadata,
          spec: news.spec,
        });

        return attributesOf(written);
      }

      const attributes = attributesOf(live.value);

      if (
        attributes.folderUid === news.folderUid &&
        subsetEqual(comparable(news.spec), comparable(live.value.spec))
      ) {
        return attributes;
      }

      const written = yield* Services.alertingRules.replaceAlertRule({
        namespace: ns,
        name: news.uid,
        apiVersion: API_VERSION,
        kind: KIND,
        metadata: {
          ...metadata,
          ...lockedAt(live.value.metadata.resourceVersion),
        },
        spec: news.spec,
      });

      return attributesOf(written);
    }),
    delete: Effect.fn(function* ({ olds }) {
      const ns = yield* namespace;
      yield* Services.alertingRules
        .deleteAlertRule({ namespace: ns, name: olds.uid })
        .pipe(Effect.catchTag('NotFound', () => Effect.void));
    }),
  });
