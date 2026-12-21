import {
  createRepoVariable,
  deleteRepoVariable,
  getRepoVariable,
  updateRepoVariable,
} from '@distilled.cloud/forgejo/repository';
import { Unowned } from 'alchemy/AdoptPolicy';
import { isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Effect from 'effect/Effect';

import {
  isRepositoryAt,
  isSameLocation,
  type Location,
  locationOf,
} from './location.ts';
import type { Providers } from './providers.ts';

export interface VariableProps extends Location {
  /** Variable value, in plain text. Updates in place. */
  value: string;
}

export interface VariableAttributes extends Location {
  /** Variable value. */
  value: string;
}

export type Variable = Resource<
  'Gitea.Variable',
  VariableProps,
  VariableAttributes,
  never,
  Providers
>;

/**
 * A Gitea Actions variable of a repository, for values that are not secret.
 *
 * A variable already in the repository that this stack didn't make needs
 * `--adopt`. Changing its value clears its description.
 *
 * @see https://docs.gitea.com/usage/actions/actions-variables
 *
 * ### Creating a Variable
 * **Example:** The stage a workflow deploys
 * ```typescript
 * yield* Gitea.Variable("DeployStage", {
 *   owner: "my-org",
 *   repository: "my-repo",
 *   name: "DEPLOY_STAGE",
 *   value: "prod",
 * });
 * ```
 *
 * @resource
 */
export const Variable = Resource<Variable>('Gitea.Variable');

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const VariableProvider = () =>
  Provider.succeed(Variable, {
    list: () => Effect.succeed([]),
    read: Effect.fn(function* ({ olds, output }) {
      const live = yield* getVariable(olds);

      if (live === undefined) return undefined;
      const attributes = { ...locationOf(olds), value: live.data };

      return output ? attributes : Unowned(attributes);
    }),
    diff: ({ news, olds }) =>
      Effect.sync(() =>
        !isResolved<VariableProps>(news) || isSameLocation(news, olds)
          ? undefined
          : ({ action: 'replace' } as const),
      ),
    reconcile: Effect.fn(function* ({ news, olds }) {
      const live = yield* getVariable(news);

      if (live === undefined) {
        yield* createRepoVariable({ ...request(news), value: news.value }).pipe(
          // A retried create finds the variable its first attempt made.
          Effect.catchTag('Conflict', () => updateVariable(news)),
        );
      } else if (live.data !== news.value) {
        yield* updateVariable(news);
      }

      // A move is normally a replacement. One whose new location was unknown
      // while planning arrives here instead.
      if (olds !== undefined && !isSameLocation(news, olds))
        yield* deleteVariable(olds);

      return { ...locationOf(news), value: news.value };
    }),
    delete: Effect.fn(function* ({ olds }) {
      yield* deleteVariable(olds);
    }),
  });

const request = ({ owner, repository, name }: Location) => ({
  owner,
  repo: repository,
  variablename: name,
});

const getVariable = (location: Location) =>
  getRepoVariable(request(location)).pipe(
    Effect.catchTag('NotFound', () => Effect.undefined),
  );

const updateVariable = (props: VariableProps) =>
  updateRepoVariable({ ...request(props), value: props.value });

const deleteVariable = Effect.fn(function* (location: Location) {
  if (!(yield* isRepositoryAt(location))) return;
  yield* deleteRepoVariable(request(location)).pipe(
    Effect.catchTag('NotFound', () => Effect.void),
  );
});
