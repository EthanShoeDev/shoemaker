import type { ForgejoOpContext } from '@distilled.cloud/forgejo';
import {
  getRepo,
  type GetRepoError,
} from '@distilled.cloud/forgejo/repository';
import * as Effect from 'effect/Effect';
import * as Str from 'effect/String';

/** Where an Actions secret or variable is, which is its whole identity. */
export interface Location {
  /** Repository owner (user or organization). Changing it replaces the resource. */
  owner: string;
  /** Repository name. Changing it replaces the resource. */
  repository: string;
  /**
   * Name workflows read it by. Gitea stores it in upper case, and refuses
   * `CI` and names starting with `GITEA_` or `GITHUB_`. Changing it replaces
   * the resource.
   */
  name: string;
}

export const locationOf = ({
  owner,
  repository,
  name,
}: Location): Location => ({
  owner,
  repository,
  name: Str.toUpperCase(name),
});

const isSame = (a: string, b: string) =>
  Str.toLowerCase(a) === Str.toLowerCase(b);

/**
 * Gitea ignores case in all three. Taking `foo` and `FOO` for two secrets
 * would replace one with the other: write it, then delete it.
 */
export const isSameLocation = (a: Location, b: Location) =>
  isSame(a.owner, b.owner) &&
  isSame(a.repository, b.repository) &&
  isSame(a.name, b.name);

/**
 * Whether the repository is still the one at its path. Gitea redirects a
 * renamed or transferred repository's old path to the new one, for deletes
 * too, so deleting what a stack left at the old path would delete what it
 * just wrote at the new one.
 */
export const isRepositoryAt = ({
  owner,
  repository,
}: Location): Effect.Effect<boolean, GetRepoError, ForgejoOpContext> =>
  getRepo({ owner, repo: repository }).pipe(
    Effect.map((live) => isSame(live.full_name, `${owner}/${repository}`)),
    Effect.catchTag('NotFound', () => Effect.succeed(false)),
  );
