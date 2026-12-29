import * as Alchemist from 'alchemy/Alchemist';
import { ProfileStore } from 'alchemy/Auth/Profile';
import { UserFacingError } from 'alchemy/UserFacingError';
import * as Effect from 'effect/Effect';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import {
  browserLogin,
  describeLogin,
} from '../../infisical/src/browser-login.ts';

const PROVIDER = 'Infisical';
const USER_TOKEN = 'access-token';

export class LoginError extends Schema.TaggedError<
  LoginError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/login/LoginError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/**
 * Log in to the Infisical at `INFISICAL_DOMAIN` in the browser and store the
 * token in the alchemy profile, as `alchemy profile edit --method access-token`
 * would. Everything that can refuse does so before the browser opens.
 */
export const loginToInfisical = Effect.fn('alchemyShell.loginToInfisical')(
  function* (options: {
    readonly shellEnv: Readonly<Record<string, string>>;
    readonly profile: string | undefined;
    readonly entrypoint: string | undefined;
    readonly replace: boolean;
  }) {
    const domain = Str.trim(options.shellEnv.INFISICAL_DOMAIN ?? '');

    if (Str.isEmpty(domain)) {
      return yield* LoginError.make({
        message:
          'INFISICAL_DOMAIN is unset, so nothing says where the self-hosted Infisical is. Set it in this shell.',
      });
    }

    const profiles = yield* ProfileStore;
    const profile = options.profile ?? (yield* profiles.current).name;
    const { providers } = yield* profiles.ensureProfile(profile);
    const stored = providers[PROVIDER];

    if (
      stored !== undefined &&
      stored.method !== USER_TOKEN &&
      !options.replace
    ) {
      return yield* LoginError.make({
        message: `Alchemy profile '${profile}' already logs in to Infisical with a machine identity, which renews itself. Pass --replace to use your own account instead; the profile then forgets the identity's client secret.`,
      });
    }

    const entrypoint = options.entrypoint ?? Alchemist.DEFAULT_ENTRYPOINT;

    // Storing the login imports the stack, which may refuse this profile: find
    // out now. The registry is memoized, so this costs nothing twice.
    yield* Alchemist.Profile.providers({ profile, entrypoint });

    const login = yield* browserLogin(domain);

    yield* Alchemist.Profile.configure({
      profile,
      provider: PROVIDER,
      entrypoint,
      action: stored === undefined ? 'add' : 'reconfigure',
      method: USER_TOKEN,
      values: { token: login.token, apiBaseUrl: Redacted.make(domain) },
    });

    return `Alchemy profile '${profile}' is logged in to Infisical as ${describeLogin(login)}.`;
  },
);
