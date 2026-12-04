import * as infisical from "@distilled.cloud/infisical";
import { fromApiKey, type Credentials } from "@distilled.cloud/infisical/Credentials";
import {
  InfisicalAuth,
  type InfisicalAuthConfig,
  type InfisicalResolvedCredentials,
} from "@alchemy.run/infisical/AuthProvider";
import { resolveProviderConfig } from "alchemy/Auth/Resolve";
import { CredentialsConfig, type SecretsEntry, type SecretsLayer } from "alchemy/Secrets/Provider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { StoreError, type Store, type WriteRequest } from "../../secrets/src/Secret.ts";

/** Where a stage's values live in Infisical. */
export interface InfisicalTarget {
  /** Project slug, or the project's UUID. */
  readonly project: string;
  /** Environment slug, e.g. `dev` or `prod`. */
  readonly environment: string;
  /** @default "/" */
  readonly path?: string;
}

export interface InfisicalStoreOptions {
  /** The project, environment and folder a stage reads: the same function the stack's `Infisical.Secrets` uses. */
  readonly target: (stage: string) => InfisicalTarget;
  /** A `secrets` entry run before every login, such as the stack's host guard. */
  readonly guard?: SecretsEntry;
  /**
   * Credentials to use instead of logging in through the alchemy profile or
   * `INFISICAL_TOKEN`. For tests and hosts that already hold a client.
   */
  readonly credentials?: Layer.Layer<Credentials>;
}

const isUUID = Schema.is(Schema.String.check(Schema.isUUID()));

const describe = ({ project, environment, path }: InfisicalTarget) =>
  `Infisical project ${project} environment ${environment}${path === undefined || path === "/" ? "" : ` folder ${path}`}`;

const messageOf = (cause: unknown) =>
  Predicate.hasProperty(cause, "message") && typeof cause.message === "string"
    ? cause.message
    : String(cause);

const tagOf = (cause: unknown) =>
  Predicate.hasProperty(cause, "_tag") && typeof cause._tag === "string" ? cause._tag : undefined;

/** A failed request, named by its target and never by a value. */
const failure = (target: InfisicalTarget, action: string) => (cause: unknown) =>
  new StoreError({
    message:
      tagOf(cause) === "Forbidden"
        ? `Infisical refused to ${action} in ${describe(target)}: ${messageOf(cause)}. The identity your alchemy profile logs in as needs write access there.`
        : `Infisical could not ${action} in ${describe(target)}: ${messageOf(cause)}`,
  });

const isSecretsProvider = (entry: SecretsEntry): entry is Extract<SecretsEntry, { readonly layer: SecretsLayer }> =>
  Predicate.hasProperty(entry, "_tag") && Predicate.hasProperty(entry, "layer");

/**
 * Log in as `Infisical.Secrets` does: environment credentials
 * (`INFISICAL_TOKEN`, or `INFISICAL_IDENTITY_ID` with an OIDC token) first,
 * then the alchemy profile. The guard runs before any of it.
 */
const login = (options: InfisicalStoreOptions) =>
  Effect.gen(function* () {
    if (options.guard !== undefined) {
      const guard: SecretsLayer = isSecretsProvider(options.guard) ? options.guard.layer : options.guard;
      yield* Effect.scoped(Layer.build(Layer.fresh(guard))).pipe(
        Effect.mapError((cause) => new StoreError({ message: messageOf(cause) })),
      );
    }
    if (options.credentials !== undefined) return options.credentials;
    const resolved = yield* resolveProviderConfig<InfisicalAuthConfig, InfisicalResolvedCredentials>(
      "Infisical",
    ).pipe(Effect.provide(InfisicalAuth));
    const { token, apiBaseUrl } = yield* resolved.resolve;
    return fromApiKey({ apiKey: token, apiBaseUrl });
  }).pipe(
    Effect.provide(CredentialsConfig),
    Effect.mapError((cause) =>
      cause instanceof StoreError
        ? cause
        : new StoreError({ message: `Could not log in to Infisical: ${messageOf(cause)}` }),
    ),
  );

/**
 * Where `alchemy-shell set` writes a value a person holds: the Infisical
 * project and environment the stack reads for a stage. Each value is a shared
 * secret, its comment the definition's description.
 *
 * ```ts
 * export const infisicalStore = InfisicalStore({ target: infisicalTarget, guard: infisicalGuard });
 * ```
 */
export const InfisicalStore = (options: InfisicalStoreOptions): Store<unknown> => {
  const withClient = <A, E, R>(
    stage: string,
    action: string,
    use: (target: InfisicalTarget, projectId: string) => Effect.Effect<A, E, R>,
  ) =>
    Effect.gen(function* () {
      const target = options.target(stage);
      const credentials = yield* login(options);
      return yield* Effect.gen(function* () {
        const projectId = isUUID(target.project)
          ? target.project
          : (yield* infisical.getProjectBySlug({ slug: target.project })).id;
        return yield* use(target, projectId);
      }).pipe(Effect.provide(credentials), Effect.mapError(failure(target, action)));
    });

  const request = (target: InfisicalTarget, projectId: string, name: string) => ({
    projectId,
    environment: target.environment,
    secretPath: target.path ?? "/",
    secretName: name,
    type: "shared" as const,
  });

  const exists = (name: string, stage: string) =>
    withClient(stage, `read ${name}`, (target, projectId) =>
      infisical.getSecretByNameV4({ ...request(target, projectId, name), viewSecretValue: false }).pipe(
        Effect.as(true),
        Effect.catchTag("NotFound", () => Effect.succeed(false)),
      ),
    );

  const write = ({ name, value, comment, stage }: WriteRequest) =>
    withClient(stage, `write ${name}`, (target, projectId) =>
      Effect.gen(function* () {
        const base = { ...request(target, projectId, name), secretValue: Redacted.value(value) };
        const present = yield* infisical
          .getSecretByNameV4({ ...request(target, projectId, name), viewSecretValue: false })
          .pipe(
            Effect.as(true),
            Effect.catchTag("NotFound", () => Effect.succeed(false)),
          );
        const response = present
          ? yield* infisical.updateSecretV4({ ...base, secretComment: comment })
          : yield* infisical.createSecretV4({ ...base, secretComment: comment });
        if ("approval" in response) {
          return yield* new StoreError({
            message: `Infisical holds the write of ${name} for approval ${response.approval.id} under the project's change policy; approve it in Infisical.`,
          });
        }
      }),
    );

  return {
    target: (stage) => Effect.sync(() => describe(options.target(stage))),
    exists,
    write,
  };
};
