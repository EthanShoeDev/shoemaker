import { lazyCredentials } from 'alchemy/Auth/Resolve';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { config, Credentials } from 'shoemaker-alchemy/distilled-grafana';

import {
  GRAFANA_AUTH_PROVIDER_NAME,
  type GrafanaResolvedCredentials,
} from './auth-provider.ts';

/**
 * Credentials from `GRAFANA_URL` and `GRAFANA_TOKEN` when both are set,
 * otherwise from the selected alchemy profile.
 */
// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's fromAuthProvider() shape: every provider package's Credentials module has it
export const fromAuthProvider = () =>
  Layer.effect(
    Credentials,
    lazyCredentials<GrafanaResolvedCredentials, never>()(
      GRAFANA_AUTH_PROVIDER_NAME,
      ({ url, token, namespace }) =>
        config({ apiKey: token, apiBaseUrl: url, namespace }),
    ),
  );

/** The namespace every path is under, from the resolved login. */
export const namespace = Effect.flatten(Credentials).pipe(
  Effect.map((resolved) => resolved.namespace),
);
