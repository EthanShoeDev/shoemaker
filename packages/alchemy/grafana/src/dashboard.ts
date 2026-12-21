import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { Services } from 'shoemaker-alchemy/distilled-grafana';

import {
  FOLDER_ANNOTATION,
  folderAnnotation,
  lockedAt,
  subsetEqual,
} from './compare.ts';
import { namespace } from './credentials.ts';
import { allPages } from './pages.ts';
import type { Providers } from './providers.ts';

export interface DashboardProps {
  /** The dashboard's uid: its identity, and the name in its URL. */
  uid: string;
  /** The folder it's filed under. In the root when absent. */
  folderUid?: string | undefined;
  /** The dashboard, in Grafana's v2 schema (elements and a layout). */
  spec: Services.dashboard.DashboardSpec;
}

export interface DashboardAttributes {
  uid: string;
  folderUid: string | undefined;
  title: string;
}

export type Dashboard = Resource<
  'Grafana.Dashboard',
  DashboardProps,
  DashboardAttributes,
  never,
  Providers
>;

/**
 * A Grafana dashboard, on `dashboard.grafana.app/v2`, the schema of
 * Grafana's dynamic dashboards: panels are `elements`, placed by a `layout`.
 *
 * A dashboard is rewritten only when what the stack declares differs from
 * what Grafana holds, so a field Grafana fills in, or one edited in the UI
 * that the declaration leaves out, stays as it is. Each write is optimistically
 * locked, so an edit made between reading and writing fails the deploy
 * rather than being overwritten.
 *
 * A dashboard already at the uid that this stack didn't make needs `--adopt`.
 *
 * ### Creating a Dashboard
 * ```typescript
 * yield* Grafana.Dashboard("Overview", {
 *   uid: "overview",
 *   folderUid: folder.uid,
 *   spec: {
 *     title: "Overview",
 *     annotations: [],
 *     cursorSync: "Off",
 *     elements: {},
 *     layout: { kind: "GridLayout", spec: { items: [] } },
 *     links: [],
 *     preload: false,
 *     tags: [],
 *     timeSettings: {
 *       from: "now-6h",
 *       to: "now",
 *       autoRefresh: "",
 *       autoRefreshIntervals: ["30s", "1m", "5m"],
 *       hideTimepicker: false,
 *       fiscalYearStartMonth: 0,
 *     },
 *     variables: [],
 *   },
 * });
 * ```
 *
 * @resource
 */
export const Dashboard = Resource<Dashboard>('Grafana.Dashboard');

const attributesOf = (
  live: Services.dashboard.Dashboard,
): DashboardAttributes => ({
  uid: live.metadata.name ?? '',
  folderUid: live.metadata.annotations?.[FOLDER_ANNOTATION],
  title: live.spec.title,
});

const find = Effect.fn(function* (uid: string) {
  const ns = yield* namespace;

  return yield* Services.dashboard
    .getDashboard({ namespace: ns, name: uid })
    .pipe(
      Effect.asSome,
      Effect.catchTag('NotFound', () => Effect.succeedNone),
    );
});

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const DashboardProvider = () =>
  Provider.succeed(Dashboard, {
    stables: ['uid'],
    list: Effect.fn(function* () {
      const ns = yield* namespace;

      const dashboards = yield* allPages((page) =>
        Services.dashboard.listDashboard({ namespace: ns, ...page }),
      );

      return Arr.map(dashboards, attributesOf);
    }),
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* find(olds.uid);

      if (Option.isNone(live)) return undefined;
      const attributes = attributesOf(live.value);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<DashboardProps>(news) || news.uid === olds.uid
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news }) {
      const ns = yield* namespace;

      const metadata = {
        name: news.uid,
        annotations: folderAnnotation(news.folderUid),
      };

      const live = yield* find(news.uid);

      if (Option.isNone(live)) {
        const written = yield* Services.dashboard.createDashboard({
          namespace: ns,
          metadata,
          spec: news.spec,
          status: {},
        });

        return attributesOf(written);
      }

      // Every write bumps the version and adds a row to the dashboard's
      // history, so an unchanged dashboard isn't rewritten.
      const attributes = attributesOf(live.value);

      if (
        (attributes.folderUid ?? '') === (news.folderUid ?? '') &&
        subsetEqual(news.spec, live.value.spec)
      ) {
        return attributes;
      }

      const written = yield* Services.dashboard.replaceDashboard({
        namespace: ns,
        name: news.uid,
        metadata: {
          ...metadata,
          ...lockedAt(live.value.metadata.resourceVersion),
        },
        spec: news.spec,
        status: {},
      });

      return attributesOf(written);
    }),
    delete: Effect.fn(function* ({ olds }) {
      const ns = yield* namespace;
      yield* Services.dashboard
        .deleteDashboard({ namespace: ns, name: olds.uid })
        .pipe(Effect.catchTag('NotFound', () => Effect.void));
    }),
  });
