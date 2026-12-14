import { getEnvRedactedRequired, getEnvRequired } from 'alchemy/Auth/Env';
import {
  makeStoredAuthProvider,
  storedSecret,
  storedValueText,
} from 'alchemy/Auth/StoredAuthProvider';
import * as Effect from 'effect/Effect';
import * as Redacted from 'effect/Redacted';

export const GITEA_AUTH_PROVIDER_NAME = 'Gitea';
export const GITEA_URL_ENV = 'GITEA_URL';
export const GITEA_TOKEN_ENV = 'GITEA_TOKEN';

export interface GiteaResolvedCredentials {
  /** The instance's URL, as entered. */
  readonly url: string;
  readonly token: Redacted.Redacted;
}

const validateUrl = (value: string) =>
  /^https?:$/.test(URL.parse(value)?.protocol ?? '')
    ? undefined
    : 'Must be an http(s) URL, e.g. https://gitea.example.com';

const giteaAuth = makeStoredAuthProvider<GiteaResolvedCredentials>({
  provider: GITEA_AUTH_PROVIDER_NAME,
  // Gitea is self-hosted, so the instance is part of the login: one profile
  // says both where to connect and as whom.
  fields: [
    {
      name: 'url',
      label: 'Gitea URL',
      placeholder: 'https://gitea.example.com',
      validate: validateUrl,
    },
    {
      name: 'token',
      label: 'Gitea access token',
      description:
        'From Settings -> Applications on the instance, with repository read and write permission.',
      secret: true,
    },
  ],
  toResolved: (values) => ({
    url: storedValueText(values.url) ?? '',
    token: storedSecret(values.token) ?? Redacted.make(''),
  }),
  readEnvironment: Effect.all(
    {
      url: getEnvRequired(GITEA_URL_ENV),
      token: getEnvRedactedRequired(GITEA_TOKEN_ENV),
    },
    { concurrency: 1 },
  ),
  environment: [
    {
      name: GITEA_URL_ENV,
      required: true,
      description: "The Gitea instance's URL",
    },
    {
      name: GITEA_TOKEN_ENV,
      required: true,
      secret: true,
      description: 'A Gitea access token',
    },
  ],
});

/**
 * Registers the Gitea login, an instance URL and an access token, so
 * `alchemy profile edit --add Gitea` can configure it.
 */
export const GiteaAuth = giteaAuth.layer;
