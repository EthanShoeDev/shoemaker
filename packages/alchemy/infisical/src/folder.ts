import * as infisical from '@distilled.cloud/infisical';
import { unownedUnlessPrevious } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import type { Input } from 'alchemy/Input';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Str from 'effect/String';

import type { Providers } from './providers.ts';

export interface FolderProps {
  /** Project UUID. Changing it replaces the folder. */
  project: string;
  /** Environment slug. Changing it replaces the folder. */
  environment: string;
  /**
   * Path of the folder it sits in, which must already exist. Changing it
   * replaces the folder.
   * @default "/"
   */
  path?: string;
  /** Folder name. Renames the folder in place, with everything in it. */
  name: string;
  /** Description. Updates in place. @default "" */
  description?: string;
}

export interface FolderAttributes {
  /** Folder UUID. */
  id: string;
  /** Project UUID. */
  project: string;
  /** Environment slug. */
  environment: string;
  /** Path of the folder it sits in. */
  path: string;
  /** Folder name. */
  name: string;
  /** Description. */
  description: string;
  /**
   * The folder's own path, for the `path` of a secret or folder in it, such
   * as `/ci`.
   */
  secretPath: string;
}

export type Folder = Resource<
  'Infisical.Folder',
  FolderProps,
  FolderAttributes,
  never,
  Providers
>;

/**
 * A folder in an Infisical environment, for secrets and other folders. Pass
 * its `secretPath` as an `Infisical.Secret`'s `path`, so the secret is
 * written after the folder exists. Infisical folders carry no tags: a folder
 * already at the path that this stack didn't make needs `--adopt`.
 *
 * Deleting it deletes everything in it, as deleting a folder in Infisical
 * does.
 *
 * Changing project, environment or path replaces the folder; name and
 * description update in place.
 *
 * @see https://infisical.com/docs/api-reference/endpoints/folders/create
 *
 * ### Creating a Folder
 * **Example:** A folder for the values CI reads
 * ```typescript
 * const folder = yield* Infisical.Folder("Ci", {
 *   project: project.id,
 *   environment: "prod",
 *   name: "ci",
 * });
 *
 * yield* Infisical.Secret("ApiToken", {
 *   project: project.id,
 *   environment: "prod",
 *   path: folder.secretPath,
 *   name: "API_TOKEN",
 *   value: token.value,
 * });
 * ```
 *
 * @resource
 */
export const Folder = Resource<Folder>('Infisical.Folder');

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const FolderProvider = () =>
  Provider.succeed(Folder, {
    list: () => Effect.succeed([]),
    read: Effect.fn(function* ({ olds, output, previous }) {
      if (output) {
        const live = yield* getFolder(output.id);

        return live ? attributes(output, live) : undefined;
      }

      // Nothing records who made a folder, so one found at the declared path
      // is this stack's only when it is the generation being replaced.
      const key = keyOf(olds);
      const live = yield* findFolder(key, olds.name);

      return live
        ? unownedUnlessPrevious(attributes(key, live), previous, 'id')
        : undefined;
    }),
    diff: Effect.fn(function* ({ news, output }) {
      if (!output) return undefined;

      if (!isSameKey(news, output)) return { action: 'replace' } as const;

      if (!isResolved<FolderProps>(news)) return { action: 'update' } as const;
      const live = yield* getFolder(output.id);

      return live && isCurrent(attributes(output, live), news)
        ? undefined
        : ({ action: 'update' } as const);
    }),
    reconcile: Effect.fn(function* ({ news, output }) {
      const key = keyOf(news);
      const observed = output ? yield* getFolder(output.id) : undefined;

      if (!observed) {
        const { folder } = yield* (
          infisical
            .createSecretFolder({
              ...request(key),
              name: news.name,
              description: news.description ?? '',
            })
            // A retried create can fail on the name the first attempt took.
            .pipe(infisical.Retry.none)
        );

        return attributes(key, folder);
      }

      const live = attributes(key, observed);

      if (isCurrent(live, news)) return live;

      const { folder } = yield* infisical.updateSecretFolder({
        ...request(key),
        folderId: live.id,
        name: news.name,
        description: news.description ?? '',
      });

      return attributes(key, folder);
    }),
    delete: Effect.fn(function* ({ output }) {
      yield* infisical
        .deleteSecretFolder({ ...request(output), folderIdOrName: output.id })
        .pipe(
          Effect.asVoid,
          Effect.catchTag('NotFound', () => Effect.void),
        );
    }),
  });

interface Key {
  readonly project: string;
  readonly environment: string;
  readonly path: string;
}

const keyFields = ['project', 'environment', 'path'] as const;

/** The declared project, environment and path are resolved and are the folder's. */
const isSameKey = (news: Input<FolderProps>, output: FolderAttributes) =>
  Arr.every(keyFields, (field) => {
    const value = Predicate.hasProperty(news, field) ? news[field] : undefined;

    if (!isResolved(value)) return false;

    return (field === 'path' ? (value ?? '/') : value) === output[field];
  });

const keyOf = (props: FolderProps): Key => ({
  project: props.project,
  environment: props.environment,
  path: props.path ?? '/',
});

const request = (key: Key) => ({
  projectId: key.project,
  environment: key.environment,
  path: key.path,
});

const isCurrent = (live: FolderAttributes, props: FolderProps) =>
  live.name === props.name && live.description === (props.description ?? '');

const getFolder = (id: string) =>
  infisical.getSecretFolderById({ id }).pipe(
    Effect.map(({ folder }) => folder),
    Effect.catchTag('NotFound', () => Effect.undefined),
  );

const findFolder = (key: Key, name: string) =>
  infisical.listSecretFolders(request(key)).pipe(
    Effect.map(({ folders }) =>
      Option.getOrUndefined(
        Arr.findFirst(folders, (folder) => folder.name === name),
      ),
    ),
    Effect.catchTag('NotFound', () => Effect.undefined),
  );

const attributes = (
  key: Key,
  folder: {
    readonly id: string;
    readonly name: string;
    readonly description?: string | null | undefined;
  },
): FolderAttributes => ({
  id: folder.id,
  project: key.project,
  environment: key.environment,
  path: key.path,
  name: folder.name,
  description: folder.description ?? '',
  secretPath: `${Str.endsWith(key.path, '/') ? key.path : `${key.path}/`}${folder.name}`,
});
