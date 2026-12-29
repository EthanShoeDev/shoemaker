// The generator's guard (packages/cli/src/generators/infra/infisical.ts),
// kept identical below this header by a test.
import {
  ProfileStore,
  SuppressMissingProviderConfig,
} from 'alchemy/Auth/Profile';
import {
  Clock,
  Config,
  ConfigProvider,
  Effect,
  Option,
  Result,
  Schema,
  String,
} from 'effect';
import { Base64Url } from 'effect/encoding';

// Refuses an Infisical login that would not reach the self-hosted instance in
// INFISICAL_DOMAIN, before anything is sent. Alchemy logs in from the
// environment when INFISICAL_TOKEN or INFISICAL_IDENTITY_ID is set (always in
// CI), against INFISICAL_API_URL, and otherwise from the alchemy profile,
// against the API URL stored there. Left blank, either one means Infisical's
// cloud, which would receive the credential. It also refuses a user token that
// has expired, naming the command that logs in again.

export class InfisicalHostMismatch extends Schema.TaggedError<
  InfisicalHostMismatch,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/infra/infisical-guard/InfisicalHostMismatch', {
  message: Schema.String,
}) {}

export class InfisicalLoginExpired extends Schema.TaggedError<
  InfisicalLoginExpired,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/infra/infisical-guard/InfisicalLoginExpired', {
  message: Schema.String,
}) {}

// The part of a profile's stored Infisical login the check reads. Only a user
// token is stored as `token`; a machine identity mints its own on each run.
const StoredLogin = Schema.Struct({
  apiBaseUrl: Schema.optional(Schema.String),
  token: Schema.optional(Schema.String),
});

const TokenClaims = Schema.fromJsonString(
  Schema.Struct({ exp: Schema.Finite }),
);

// When a user token expires, in epoch milliseconds; none if it doesn't say.
const expiry = (token: string | undefined) =>
  Option.fromNullishOr(token).pipe(
    Option.flatMap((value) =>
      Option.fromNullishOr(String.split(value, '.')[1]),
    ),
    Option.flatMap((payload) =>
      Result.getSuccess(Base64Url.decodeString(payload)),
    ),
    Option.flatMap(Schema.decodeOption(TokenClaims)),
    Option.map(({ exp }) => exp * 1000),
  );

const PROFILE_COMMAND =
  'alchemy profile edit --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN';

// A variable from the shell, as alchemy's own Infisical login reads it: never
// one an earlier secrets entry loaded.
export const shellValue = (name: string) =>
  Effect.gen(function* () {
    const value = yield* Config.option(Config.String(name));

    return Option.filter(value, String.isNonEmpty);
  }).pipe(
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromEnv(),
    ),
  );

const host = (url: string) => String.replace(/\/+$/u, '')(String.trim(url));

const mismatch = (message: string) =>
  Effect.fail(InfisicalHostMismatch.make({ message }));

const check = Effect.gen(function* () {
  // alchemy builds the stack offline to discover its auth providers, which is
  // how `alchemy profile edit --add Infisical` itself runs.
  if (yield* SuppressMissingProviderConfig) return;
  const domain = yield* shellValue('INFISICAL_DOMAIN');
  const apiUrl = yield* shellValue('INFISICAL_API_URL');
  const ciFlag = yield* shellValue('CI');
  const ci = Option.getOrElse(ciFlag, () => '') === 'true';
  const token = yield* shellValue('INFISICAL_TOKEN');
  const identity = yield* shellValue('INFISICAL_IDENTITY_ID');

  if (ci || Option.isSome(token) || Option.isSome(identity)) {
    if (Option.isNone(apiUrl)) {
      return yield* mismatch(
        "INFISICAL_API_URL is unset, so the Infisical login would go to Infisical's cloud. Set it to the self-hosted instance.",
      );
    }

    if (
      !ci &&
      (Option.isNone(domain) || host(apiUrl.value) !== host(domain.value))
    ) {
      return yield* mismatch(
        'INFISICAL_API_URL is not INFISICAL_DOMAIN, so the Infisical login would go to another host.',
      );
    }

    return;
  }

  if (Option.isNone(domain)) {
    return yield* mismatch(
      'INFISICAL_DOMAIN is unset, so nothing says where the self-hosted Infisical is. Set it in this shell.',
    );
  }

  const profiles = yield* ProfileStore;
  const { name } = yield* profiles.current;
  const profile = yield* profiles.getProfile(name);
  const stored = profile?.providers.Infisical;

  // No Infisical login at all: alchemy's own error says how to add one.
  if (stored === undefined) return;
  const login = yield* Schema.decodeUnknownEffect(StoredLogin)(stored);

  const target = Option.filter(
    Option.fromNullishOr(login.apiBaseUrl),
    String.isNonEmpty,
  );

  if (Option.isNone(target) || host(target.value) !== host(domain.value)) {
    const where = Option.isNone(target) ? "Infisical's cloud" : 'another host';

    return yield* mismatch(
      `Alchemy profile '${name}' sends its Infisical login to ${where}, not INFISICAL_DOMAIN. Fix it with: ${PROFILE_COMMAND} --profile ${name}`,
    );
  }

  const expires = expiry(login.token);

  if (
    Option.isSome(expires) &&
    expires.value <= (yield* Clock.currentTimeMillis)
  ) {
    return yield* InfisicalLoginExpired.make({
      message: `Alchemy profile '${name}' has an expired Infisical login. Log in again with: bun run secrets:login`,
    });
  }
});

// The first `secrets` entry of every stack: it passes the configuration
// through unchanged, once the check passes.
export const infisicalGuard = ConfigProvider.layer(
  Effect.gen(function* () {
    yield* check;

    return yield* ConfigProvider.ConfigProvider;
  }),
);
