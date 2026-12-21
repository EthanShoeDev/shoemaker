import {
  deleteRepoSecret,
  repoListActionsSecrets,
  updateRepoSecret,
} from '@distilled.cloud/forgejo/repository';
import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Redacted from 'effect/Redacted';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import {
  isRepositoryAt,
  isSameLocation,
  type Location,
  locationOf,
} from './location.ts';
import type { Providers } from './providers.ts';

export interface SecretProps extends Location {
  /** Secret value. Updates in place. */
  value: Redacted.Redacted;
}

export type SecretAttributes = Location;

export type Secret = Resource<
  'Gitea.Secret',
  SecretProps,
  SecretAttributes,
  never,
  Providers
>;

/**
 * A Gitea Actions secret of a repository. Gitea takes the value as it is over
 * HTTPS and never returns it, so a value changed outside the stack goes
 * unnoticed until the stack's own value changes.
 *
 * A secret already in the repository that this stack didn't make needs
 * `--adopt`, which overwrites its value and clears its description.
 *
 * @see https://docs.gitea.com/usage/actions/secrets
 *
 * ### Creating a Secret
 * **Example:** A token a workflow reads
 * ```typescript
 * yield* Gitea.Secret("DeployToken", {
 *   owner: "my-org",
 *   repository: "my-repo",
 *   name: "DEPLOY_TOKEN",
 *   value: token.value,
 * });
 * ```
 *
 * @resource
 */
export const Secret = Resource<Secret>('Gitea.Secret');

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const SecretProvider = () =>
  Provider.succeed(Secret, {
    list: () => Effect.succeed([]),
    read: Effect.fn(function* ({ olds, output }) {
      if (!(yield* secretExists(olds))) return undefined;
      const attributes = locationOf(olds);

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<SecretProps>(news) || isSameLocation(news, olds)
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news, olds }) {
      yield* updateRepoSecret({
        owner: news.owner,
        repo: news.repository,
        secretname: news.name,
        data: news.value,
      });

      // A move is normally a replacement. One whose new location was unknown
      // while planning arrives here instead.
      if (olds !== undefined && !isSameLocation(news, olds))
        yield* deleteSecret(olds);

      return locationOf(news);
    }),
    delete: Effect.fn(function* ({ olds }) {
      yield* deleteSecret(olds);
    }),
  });

const secretExists = Effect.fn(function* ({
  owner,
  repository,
  name,
}: Location) {
  // Gitea caps the page size, so only an empty page says there are no more.
  const found = yield* Stream.paginate(1, (page) =>
    repoListActionsSecrets({ owner, repo: repository, page }).pipe(
      Effect.catchTag('NotFound', () => Effect.succeed([])),
      Effect.map(
        (secrets) =>
          [
            secrets,
            secrets.length === 0 ? Option.none() : Option.some(page + 1),
          ] as const,
      ),
    ),
  ).pipe(
    Stream.filter((secret) => secret.name === Str.toUpperCase(name)),
    Stream.runHead,
  );

  return Option.isSome(found);
});

const deleteSecret = Effect.fn(function* (location: Location) {
  if (!(yield* isRepositoryAt(location))) return;
  yield* deleteRepoSecret({
    owner: location.owner,
    repo: location.repository,
    secretname: location.name,
  }).pipe(Effect.catchTag('NotFound', () => Effect.void));
});
