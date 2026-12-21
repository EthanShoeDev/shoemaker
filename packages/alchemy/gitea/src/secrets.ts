import type { Input } from 'alchemy/Input';
import * as Output from 'alchemy/Output';
import { isEffectOf } from 'alchemy/Util/effect';
import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';

import { Secret } from './secret.ts';

export interface SecretsProps {
  /** Repository owner (user or organization). */
  owner: Input<string>;
  /** Repository name. */
  repository: Input<string>;
  /**
   * Values by secret name. Each becomes one `Gitea.Secret`, with the name as
   * its logical ID too. Plain strings are redacted.
   */
  secrets: Record<string, Input<string | Redacted.Redacted>>;
}

/**
 * Several Gitea Actions secrets of one repository.
 *
 * ### Creating Secrets
 * **Example:** What CI logs in with
 * ```typescript
 * yield* Gitea.Secrets({
 *   owner: "my-org",
 *   repository: "my-repo",
 *   secrets: {
 *     CLOUDFLARE_API_TOKEN: token.value,
 *     CLOUDFLARE_ACCOUNT_ID: accountId,
 *   },
 * });
 * ```
 */
export const Secrets = ({ owner, repository, secrets }: SecretsProps) =>
  Effect.forEach(
    Rec.toEntries(secrets),
    ([name, value]) =>
      Secret(name, { owner, repository, name, value: liftValue(value) }),
    { concurrency: 1 },
  );

// From @alchemy.run/github's Secrets: a lazy value is redacted once the engine
// resolves it, since `Redacted.make(input)` would hide the input from the plan.
// SAFETY: an Input of `string | Redacted` that is an Output carries that value
// type, which Output.isOutput narrows away; with Config, Effect and Output ruled
// out, what remains is the plain value.
const liftValue = (
  value: Input<string | Redacted.Redacted>,
): Input<Redacted.Redacted> =>
  Config.isConfig(value)
    ? Config.map(value, toRedacted)
    : isEffectOf<string | Redacted.Redacted>(value)
      ? Effect.map(value, toRedacted)
      : Output.isOutput(value)
        ? Output.map(
            value as Output.Output<string | Redacted.Redacted>,
            toRedacted,
          )
        : toRedacted(value as string | Redacted.Redacted);

const toRedacted = (value: string | Redacted.Redacted): Redacted.Redacted =>
  Redacted.isRedacted(value) ? value : Redacted.make(value);
