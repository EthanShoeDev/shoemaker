import * as Infisical from '@alchemy.run/infisical';

import { infisicalGuard } from './infisical-guard.ts';

// Where both stacks' `Config` values come from: the `shoemaker` project in
// the self-hosted Infisical, environment prod, read by alchemy itself with
// the alchemy profile's login, set up once with:
//   alchemy profile edit --profile personal --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN
// Values exported in the shell still win.
//
// The project's slug: infra/infisical-project.run.ts creates the project at it.
// Infisical resolves slugs for machine identities, which the profile's
// universal-auth login is.
export const INFISICAL_PROJECT = 'shoemaker';

// The `secrets` of both stacks; the guard always runs first.
export const stackSecrets = [
  infisicalGuard,
  Infisical.Secrets({ project: INFISICAL_PROJECT, environment: 'prod' }),
];
