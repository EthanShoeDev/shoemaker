import * as Infisical from '@alchemy.run/infisical';

import { infisicalGuard } from './infisical-guard.ts';

// Where both stacks' `Config` values come from: the `shoemaker` project in
// the self-hosted Infisical, environment prod, read by alchemy itself with
// the alchemy profile's login, set up once with a machine identity:
//   alchemy profile edit --profile personal --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN
// or, on a workstation, with your own account's token from the Infisical CLI:
//   infisical login --domain "$INFISICAL_DOMAIN"
//   infisical user get token --plain --silent | alchemy profile edit --profile personal --add Infisical --method access-token --set token=- --set apiBaseUrl=env:INFISICAL_DOMAIN
// That token expires with the CLI's login, after about 10 days: run both again
// with --reconfigure in place of --add.
// Values exported in the shell still win.
//
// The project's slug: infra/infisical-project.run.ts creates the project at it.
// Whoever logs in must be a member of it, your own account included: creating
// it adds only the identity that did.
export const INFISICAL_PROJECT = 'shoemaker';

// The `secrets` of both stacks; the guard always runs first.
export const stackSecrets = [
  infisicalGuard,
  Infisical.Secrets({ project: INFISICAL_PROJECT, environment: 'prod' }),
];
