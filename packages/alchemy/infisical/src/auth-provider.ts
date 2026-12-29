import {
  INFISICAL_AUTH_PROVIDER_NAME,
  InfisicalAuthConfigSchema,
  type InfisicalAuthConfig,
} from '@alchemy.run/infisical/AuthProvider';
import {
  AuthError,
  AuthProviders,
  type AuthProvider,
} from 'alchemy/Auth/AuthProvider';
import { getEnv, mapPromptCancellation } from 'alchemy/Auth/Env';
import * as Interaction from 'alchemy/Interaction';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { browserLogin, describeLogin } from './browser-login.ts';

/** Where a workstation's self-hosted Infisical is, as the generated guard reads it. */
const INFISICAL_DOMAIN_ENV = 'INFISICAL_DOMAIN';

const askInstance = (current: string | undefined) =>
  getEnv(INFISICAL_DOMAIN_ENV).pipe(
    Effect.map((domain) => domain ?? ''),
    Effect.filterOrElse(Str.isNonEmpty, () =>
      Interaction.text({
        message: 'Infisical URL',
        placeholder: 'https://infisical.example.com',
        initialValue: current ?? '',
      }),
    ),
    Effect.map(Str.trim),
  );

/** A browser login, stored as the user token upstream's provider already reads. */
const login = Effect.fn('infisical.login')(
  function* (current: string | undefined) {
    const apiBaseUrl = yield* askInstance(current);
    const result = yield* browserLogin(apiBaseUrl);
    yield* Interaction.success(
      `Infisical: logged in as ${describeLogin(result)}.`,
    );

    return {
      method: 'access-token',
      token: Redacted.value(result.token),
      apiBaseUrl,
    } satisfies InfisicalAuthConfig;
  },
  mapPromptCancellation,
  Effect.mapError((cause) =>
    Predicate.isTagged(cause, 'AuthError')
      ? cause
      : AuthError.make({ message: `Infisical: ${cause.message}`, cause }),
  ),
);

const chooseMethod = Interaction.select({
  message: 'Infisical login',
  options: [
    {
      value: 'browser' as const,
      label: 'Browser login',
      description: 'Your own account; valid for about 10 days',
    },
    {
      value: 'other' as const,
      label: 'Machine identity or pasted token',
      description: "Alchemy's own methods",
    },
  ],
}).pipe(mapPromptCancellation);

/** Upstream's provider with the browser login in front; everything else is upstream's. */
const withBrowserLogin = (
  upstream: AuthProvider,
  spawner: ChildProcessSpawner.ChildProcessSpawner['Service'],
): AuthProvider => {
  const inBrowser = (config: Parameters<AuthProvider['configure']>[1]) =>
    login(
      Option.getOrUndefined(
        Schema.decodeUnknownOption(InfisicalAuthConfigSchema)(config),
      )?.apiBaseUrl,
    ).pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    );

  return {
    ...upstream,
    configure: (profileName, current) =>
      Effect.flatMap(chooseMethod, (method) =>
        method === 'browser'
          ? inBrowser(current)
          : upstream.configure(profileName, current),
      ),
    // A user token can't be renewed, so `alchemy profile refresh` logs in again.
    login: (profileName, config, updateConfig, reload) =>
      config.method === 'access-token'
        ? inBrowser(config)
        : upstream.login(profileName, config, updateConfig, reload),
  };
};

/**
 * Adds a browser login to upstream's `Infisical` provider in
 * `alchemy profile edit` and `alchemy profile refresh`.
 *
 * It wraps the registry's entry rather than registering one: every stack that
 * uses `Infisical.providers()` registers upstream's provider again, after the
 * installed packages have contributed theirs.
 */
export const InfisicalBrowserAuth = Layer.effectDiscard(
  Effect.gen(function* () {
    const registry = yield* AuthProviders;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const registered = registry[INFISICAL_AUTH_PROVIDER_NAME];

    let provider =
      registered === undefined
        ? undefined
        : withBrowserLogin(registered, spawner);

    Object.defineProperty(registry, INFISICAL_AUTH_PROVIDER_NAME, {
      configurable: true,
      enumerable: true,
      get: () => provider,
      set: (next: AuthProvider) => {
        provider = withBrowserLogin(next, spawner);
      },
    });
  }),
);
