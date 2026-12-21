import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { Services } from 'shoemaker-alchemy/distilled-grafana';

import { FOLDER_ANNOTATION, folderAnnotation, lockedAt } from './compare.ts';
import { namespace } from './credentials.ts';
import { allPages } from './pages.ts';
import type { Providers } from './providers.ts';

export interface FolderProps {
  /** The folder's uid: its identity, and the name in its API path. */
  uid: string;
  /** What the folder is called in the UI. */
  title: string;
  /** The folder this one is nested in. At the top level when absent. */
  parentUid?: string | undefined;
}

export interface FolderAttributes {
  uid: string;
  title: string;
  parentUid: string | undefined;
}

export type Folder = Resource<
  'Grafana.Folder',
  FolderProps,
  FolderAttributes,
  never,
  Providers
>;

/**
 * A Grafana folder, on `folder.grafana.app/v1`, which dashboards and alert
 * rules are filed under.
 *
 * A folder already at the uid that this stack didn't make needs `--adopt`.
 * Grafana refuses to delete a folder that still holds dashboards or rules.
 *
 * ### Creating a Folder
 * ```typescript
 * const folder = yield* Grafana.Folder("Services", {
 *   uid: "services",
 *   title: "Services",
 * });
 * ```
 *
 * @resource
 */
export const Folder = Resource<Folder>('Grafana.Folder');

const attributesOf = (live: Services.folder.Folder): FolderAttributes => ({
  uid: live.metadata.name ?? '',
  title: live.spec.title,
  parentUid: live.metadata.annotations?.[FOLDER_ANNOTATION],
});

const find = Effect.fn(function* (uid: string) {
  const ns = yield* namespace;

  return yield* Services.folder.getFolder({ namespace: ns, name: uid }).pipe(
    Effect.asSome,
    Effect.catchTag('NotFound', () => Effect.succeedNone),
  );
});

const isSame = (attributes: FolderAttributes, props: FolderProps) =>
  attributes.title === props.title &&
  (attributes.parentUid ?? '') === (props.parentUid ?? '');

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const FolderProvider = () =>
  Provider.succeed(Folder, {
    stables: ['uid'],
    list: Effect.fn(function* () {
      const ns = yield* namespace;

      const folders = yield* allPages((page) =>
        Services.folder.listFolder({ namespace: ns, ...page }),
      );

      return Arr.map(folders, attributesOf);
    }),
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* find(olds.uid);

      if (Option.isNone(live)) return undefined;
      const attributes = attributesOf(live.value);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<FolderProps>(news) || news.uid === olds.uid
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news }) {
      const ns = yield* namespace;

      const metadata = {
        name: news.uid,
        annotations: folderAnnotation(news.parentUid),
      };

      const live = yield* find(news.uid);

      if (Option.isNone(live)) {
        const written = yield* Services.folder.createFolder({
          namespace: ns,
          metadata,
          spec: { title: news.title },
        });

        return attributesOf(written);
      }

      // An unchanged folder isn't rewritten: every write bumps its version.
      if (isSame(attributesOf(live.value), news)) {
        return attributesOf(live.value);
      }

      const written = yield* Services.folder.replaceFolder({
        namespace: ns,
        name: news.uid,
        metadata: {
          ...metadata,
          ...lockedAt(live.value.metadata.resourceVersion),
        },
        spec: { title: news.title },
      });

      return attributesOf(written);
    }),
    delete: Effect.fn(function* ({ olds }) {
      const ns = yield* namespace;
      yield* Services.folder
        .deleteFolder({
          namespace: ns,
          name: olds.uid,
        })
        .pipe(Effect.catchTag('NotFound', () => Effect.void));
    }),
  });
