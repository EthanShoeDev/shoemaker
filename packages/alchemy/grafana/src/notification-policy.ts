import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Effect from 'effect/Effect';
import { Services } from 'shoemaker-alchemy/distilled-grafana';

import { lockedAt, subsetEqual } from './compare.ts';
import { namespace } from './credentials.ts';
import type { Providers } from './providers.ts';

const API_VERSION = 'notifications.alerting.grafana.app/v1beta1';
const KIND = 'RoutingTree';

/** Grafana's name for the org's one editable policy tree. */
export const USER_DEFINED_TREE = 'user-defined';

export interface NotificationPolicyProps {
  /**
   * The whole tree: the default contact point and grouping, and the routes
   * that send matching alerts elsewhere. It replaces the org's tree.
   */
  spec: Services.alertingNotifications.RoutingTreeSpec;
}

export interface NotificationPolicyAttributes {
  /** The contact point alerts no route matches go to. */
  receiver: string;
  /** How many routes the root has. */
  routes: number;
}

export type NotificationPolicy = Resource<
  'Grafana.NotificationPolicy',
  NotificationPolicyProps,
  NotificationPolicyAttributes,
  never,
  Providers
>;

/**
 * The org's notification policy tree, on
 * `notifications.alerting.grafana.app/v1beta1`, where it's the `user-defined`
 * routing tree. Grafana has exactly one, so a stack declares at most one.
 *
 * Removing it from the stack leaves the tree as it is. Deleting the tree
 * would send every alert to Grafana's default contact point, so the SDK has
 * no call that does.
 *
 * ### Routing critical alerts to on-call
 * ```typescript
 * yield* Grafana.NotificationPolicy("Routing", {
 *   spec: {
 *     defaults: { receiver: team.title, group_by: ["grafana_folder", "alertname"] },
 *     routes: [
 *       {
 *         receiver: onCall.title,
 *         matchers: [{ label: "severity", type: "=", value: "critical" }],
 *         continue: false,
 *       },
 *     ],
 *   },
 * });
 * ```
 *
 * @resource
 */
export const NotificationPolicy = Resource<NotificationPolicy>(
  'Grafana.NotificationPolicy',
);

const attributesOf = (
  live: Services.alertingNotifications.RoutingTree,
): NotificationPolicyAttributes => ({
  receiver: live.spec.defaults.receiver,
  routes: live.spec.routes.length,
});

const userTree = Effect.fn(function* () {
  const ns = yield* namespace;

  return yield* Services.alertingNotifications.getRoutingTree({
    namespace: ns,
    name: USER_DEFINED_TREE,
  });
});

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const NotificationPolicyProvider = () =>
  Provider.succeed(NotificationPolicy, {
    // The tree always exists and no stack made it, so it's never `Unowned`:
    // that would demand `--adopt` of every stack that declares one.
    read: () => userTree().pipe(Effect.map(attributesOf)),
    list: () => userTree().pipe(Effect.map((tree) => [attributesOf(tree)])),
    reconcile: Effect.fn(function* ({ news }) {
      const ns = yield* namespace;
      const live = yield* userTree();

      // A write re-evaluates every route, so an unchanged tree isn't rewritten.
      if (subsetEqual(news.spec, live.spec)) return attributesOf(live);

      const written = yield* Services.alertingNotifications.replaceRoutingTree({
        namespace: ns,
        name: USER_DEFINED_TREE,
        apiVersion: API_VERSION,
        kind: KIND,
        metadata: {
          name: USER_DEFINED_TREE,
          ...lockedAt(live.metadata.resourceVersion),
        },
        spec: news.spec,
      });

      return attributesOf(written);
    }),
    delete: () => Effect.void,
  });
