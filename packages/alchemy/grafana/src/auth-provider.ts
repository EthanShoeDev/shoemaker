import {
  getEnv,
  getEnvRedactedRequired,
  getEnvRequired,
} from 'alchemy/Auth/Env';
import {
  makeStoredAuthProvider,
  storedSecret,
  storedValueText,
} from 'alchemy/Auth/StoredAuthProvider';
import * as Effect from 'effect/Effect';
import * as Redacted from 'effect/Redacted';

export const GRAFANA_AUTH_PROVIDER_NAME = 'Grafana';
export const GRAFANA_URL_ENV = 'GRAFANA_URL';
export const GRAFANA_TOKEN_ENV = 'GRAFANA_TOKEN';
export const GRAFANA_NAMESPACE_ENV = 'GRAFANA_NAMESPACE';

export interface GrafanaResolvedCredentials {
  /** The instance's URL, as entered. */
  readonly url: string;
  readonly token: Redacted.Redacted;
  /** The org's namespace; Grafana's single org's when absent. */
  readonly namespace: string | undefined;
}

const validateUrl = (value: string) =>
  /^https?:$/u.test(URL.parse(value)?.protocol ?? '')
    ? undefined
    : 'Must be an http(s) URL, e.g. https://grafana.example.com';

const grafanaAuth = makeStoredAuthProvider<GrafanaResolvedCredentials>({
  provider: GRAFANA_AUTH_PROVIDER_NAME,
  // Grafana is self-hosted or a Cloud stack of its own, so the instance is
  // part of the login: one profile says both where to connect and as whom.
  fields: [
    {
      name: 'url',
      label: 'Grafana URL',
      placeholder: 'https://grafana.example.com',
      validate: validateUrl,
    },
    {
      name: 'token',
      label: 'Grafana service account token',
      description:
        'From Administration -> Users and access -> Service accounts, with the Editor or Admin role.',
      secret: true,
    },
    {
      name: 'namespace',
      label: 'Namespace',
      description:
        "`org-<id>` for an org other than Grafana's first; `stacks-<id>` on Grafana Cloud.",
      optional: true,
    },
  ],
  toResolved: (values) => ({
    url: storedValueText(values.url) ?? '',
    token: storedSecret(values.token) ?? Redacted.make(''),
    namespace: storedValueText(values.namespace),
  }),
  readEnvironment: Effect.all(
    {
      url: getEnvRequired(GRAFANA_URL_ENV),
      token: getEnvRedactedRequired(GRAFANA_TOKEN_ENV),
      namespace: getEnv(GRAFANA_NAMESPACE_ENV),
    },
    { concurrency: 1 },
  ),
  environment: [
    {
      name: GRAFANA_URL_ENV,
      required: true,
      description: "The Grafana instance's URL",
    },
    {
      name: GRAFANA_TOKEN_ENV,
      required: true,
      secret: true,
      description: 'A Grafana service account token',
    },
    {
      name: GRAFANA_NAMESPACE_ENV,
      required: false,
      description: "The org's namespace, when it isn't `default`",
    },
  ],
});

/**
 * Registers the Grafana login, an instance URL, a service account token and
 * an optional namespace, so `alchemy profile edit --add Grafana` can
 * configure it.
 */
export const GrafanaAuth = grafanaAuth.layer;
