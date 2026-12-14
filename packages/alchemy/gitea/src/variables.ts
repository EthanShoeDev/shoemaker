import type { Input } from 'alchemy/Input';
import * as Effect from 'effect/Effect';
import * as Rec from 'effect/Record';

import { Variable } from './variable.ts';

export interface VariablesProps {
  /** Repository owner (user or organization). */
  owner: Input<string>;
  /** Repository name. */
  repository: Input<string>;
  /**
   * Values by variable name. Each becomes one `Gitea.Variable`, with the name
   * as its logical ID too.
   */
  variables: Record<string, Input<string>>;
}

/**
 * Several Gitea Actions variables of one repository.
 *
 * ### Creating Variables
 * **Example:** What a deploy workflow reads
 * ```typescript
 * yield* Gitea.Variables({
 *   owner: "my-org",
 *   repository: "my-repo",
 *   variables: { AWS_REGION: region, DEPLOY_STAGE: "prod" },
 * });
 * ```
 */
export const Variables = ({ owner, repository, variables }: VariablesProps) =>
  Effect.forEach(
    Rec.toEntries(variables),
    ([name, value]) => Variable(name, { owner, repository, name, value }),
    { concurrency: 1 },
  );
