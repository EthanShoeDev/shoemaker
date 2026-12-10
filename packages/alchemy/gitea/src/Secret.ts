import {
  deleteRepoSecret,
  repoListActionsSecrets,
  updateRepoSecret,
} from "@distilled.cloud/forgejo/repository";
import { Unowned } from "alchemy/AdoptPolicy";
import { isResolved } from "alchemy/Diff";
import * as Provider from "alchemy/Provider";
import { Resource } from "alchemy/Resource";
import * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";
import { isRepositoryAt, isSameLocation, type Location, locationOf } from "./Location.ts";
import type { Providers } from "./Providers.ts";

export interface SecretProps extends Location {
  /** Secret value. Updates in place. */
  value: Redacted.Redacted<string>;
}

export interface SecretAttributes extends Location {}

export type Secret = Resource<"Gitea.Secret", SecretProps, SecretAttributes, never, Providers>;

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
export const Secret = Resource<Secret>("Gitea.Secret");

export const SecretProvider = () =>
  Provider.succeed(Secret, {
    list: () => Effect.succeed([]),
    read: Effect.fn(function* ({ olds, output }) {
      if (!(yield* secretExists(olds))) return undefined;
      const attributes = locationOf(olds);
      return output ? attributes : Unowned(attributes);
    }),
    diff: Effect.fn(function* ({ news, olds }) {
      if (!isResolved<SecretProps>(news)) return undefined;
      return isSameLocation(news, olds) ? undefined : ({ action: "replace" } as const);
    }),
    reconcile: Effect.fn(function* ({ news, olds }) {
      yield* updateRepoSecret({
        owner: news.owner,
        repo: news.repository,
        secretname: news.name,
        data: news.value,
      });
      // A move is normally a replacement. One whose new location was unknown
      // while planning arrives here instead.
      if (olds !== undefined && !isSameLocation(news, olds)) yield* deleteSecret(olds);
      return locationOf(news);
    }),
    delete: Effect.fn(function* ({ olds }) {
      yield* deleteSecret(olds);
    }),
  });

const secretExists = Effect.fn(function* ({ owner, repository, name }: Location) {
  // Gitea caps the page size, so only an empty page says there are no more.
  for (let page = 1; ; page++) {
    const secrets = yield* repoListActionsSecrets({ owner, repo: repository, page }).pipe(
      Effect.catchTag("NotFound", () => Effect.succeed([])),
    );
    if (secrets.length === 0) return false;
    if (secrets.some((secret) => secret.name === name.toUpperCase())) return true;
  }
});

const deleteSecret = Effect.fn(function* (location: Location) {
  if (!(yield* isRepositoryAt(location))) return;
  yield* deleteRepoSecret({
    owner: location.owner,
    repo: location.repository,
    secretname: location.name,
  }).pipe(Effect.catchTag("NotFound", () => Effect.void));
});
