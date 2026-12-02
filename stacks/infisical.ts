import * as Infisical from '@alchemy.run/infisical';
import { SuppressMissingProviderConfig } from 'alchemy/Auth/Profile';
import { ConfigProvider, Effect, Schema } from 'effect';

import { infisicalGuard } from './infisical-guard.ts';

// Where both stacks' `Config` values come from: the `shoemaker` project in
// the self-hosted Infisical, environment prod, read by alchemy itself with
// the alchemy profile's login, set up once with:
//   alchemy profile edit --profile personal --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN
// Values exported in the shell still win.
//
// The project's UUID, once Ethan creates it (not a secret).
const INFISICAL_PROJECT: string | undefined = undefined;

export class MissingInfisicalProject extends Schema.TaggedError<
  MissingInfisicalProject,
  { readonly brand: unique symbol }
>()('MissingInfisicalProject', { message: Schema.String }) {}

// Fails a stack while the project is unset, except while alchemy discovers
// its auth providers offline, which `alchemy profile edit` needs.
const missingProject = ConfigProvider.layer(
  Effect.gen(function* () {
    if (!(yield* SuppressMissingProviderConfig)) {
      return yield* MissingInfisicalProject.make({
        message:
          'Set INFISICAL_PROJECT in stacks/infisical.ts to the shoemaker Infisical project UUID.',
      });
    }
    return yield* ConfigProvider.ConfigProvider;
  }),
);

// The `secrets` of both stacks; the guard always runs first.
export const stackSecrets =
  INFISICAL_PROJECT === undefined
    ? [infisicalGuard, missingProject]
    : [
        infisicalGuard,
        Infisical.Secrets({ project: INFISICAL_PROJECT, environment: 'prod' }),
      ];
