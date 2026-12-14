import { ConfigError } from '@distilled.cloud/core/errors';
import * as EffectConfig from 'effect/Config';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Layer from 'effect/Layer';
import type * as Redacted from 'effect/Redacted';
import * as Str from 'effect/String';

/** Grafana's default listen address. */
export const DEFAULT_API_BASE_URL = 'http://localhost:3000';

/**
 * The namespace of a single-org Grafana. Another org's is `org-<id>`, and a
 * Grafana Cloud stack's is `stacks-<id>`.
 */
export const DEFAULT_NAMESPACE = 'default';

export interface Config {
  /** A service account token, sent as `Authorization: Bearer`. */
  readonly token: Redacted.Redacted;
  /** The instance origin, without `/api` or `/apis`. */
  readonly apiBaseUrl: string;
  /** The org's namespace, which every path is under. */
  readonly namespace: string;
}

export class Credentials extends Context.Service<
  Credentials,
  Effect.Effect<Config>
>()('shoemaker-alchemy/distilled-grafana/src/credentials') {}

const origin = (url: string) =>
  Function.pipe(url, Str.replace(/\/+$/u, ''), Str.replace(/\/apis?$/u, ''));

export interface ApiKey {
  readonly apiKey: Redacted.Redacted;
  readonly apiBaseUrl?: string | undefined;
  readonly namespace?: string | undefined;
}

export const config = (key: ApiKey): Config => ({
  token: key.apiKey,
  apiBaseUrl: origin(key.apiBaseUrl ?? DEFAULT_API_BASE_URL),
  namespace: key.namespace ?? DEFAULT_NAMESPACE,
});

export const fromApiKey = (key: ApiKey) =>
  Layer.succeed(Credentials, Effect.succeed(config(key)));

/**
 * Reads `GRAFANA_TOKEN`, and `GRAFANA_URL` and `GRAFANA_NAMESPACE` when set,
 * once, when the layer is built.
 */
export const fromEnv = Layer.effect(
  Credentials,
  EffectConfig.all({
    token: EffectConfig.Redacted('GRAFANA_TOKEN'),
    apiBaseUrl: EffectConfig.String('GRAFANA_URL').pipe(
      EffectConfig.withDefault(DEFAULT_API_BASE_URL),
    ),
    namespace: EffectConfig.String('GRAFANA_NAMESPACE').pipe(
      EffectConfig.withDefault(DEFAULT_NAMESPACE),
    ),
  }).pipe(
    Effect.mapBoth({
      onSuccess: (config) =>
        Effect.succeed({ ...config, apiBaseUrl: origin(config.apiBaseUrl) }),
      onFailure: (error) =>
        new ConfigError({
          message: `Grafana needs GRAFANA_TOKEN, a service account token: ${error.message}`,
        }),
    }),
  ),
);
