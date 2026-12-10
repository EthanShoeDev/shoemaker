import type { Input } from "alchemy/Input";
import * as Output from "alchemy/Output";
import { isEffectOf } from "alchemy/Util/effect";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { Secret } from "./Secret.ts";

export interface SecretsProps {
  /** Repository owner (user or organization). */
  owner: Input<string>;
  /** Repository name. */
  repository: Input<string>;
  /**
   * Values by secret name. Each becomes one `Gitea.Secret`, with the name as
   * its logical ID too. Plain strings are redacted.
   */
  secrets: Record<string, Input<string | Redacted.Redacted<string>>>;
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
  Effect.forEach(Object.entries(secrets), ([name, value]) =>
    Secret(name, { owner, repository, name, value: liftValue(value) }),
  );

// From @alchemy.run/github's Secrets: a lazy value is redacted once the engine
// resolves it, since `Redacted.make(input)` would hide the input from the plan.
const liftValue = (
  value: Input<string | Redacted.Redacted<string>>,
): Input<Redacted.Redacted<string>> =>
  Config.isConfig(value)
    ? Config.map(value, toRedacted)
    : isEffectOf<string | Redacted.Redacted<string>>(value)
      ? Effect.map(value, toRedacted)
      : Output.isOutput(value)
        ? Output.map(value as Output.Output<string | Redacted.Redacted<string>>, toRedacted)
        : toRedacted(value as string | Redacted.Redacted<string>);

const toRedacted = (value: string | Redacted.Redacted<string>): Redacted.Redacted<string> =>
  Redacted.isRedacted(value) ? (value as Redacted.Redacted<string>) : Redacted.make(value);
