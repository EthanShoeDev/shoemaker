import { CredentialsStoreLive } from 'alchemy/Auth/Credentials';
import { ProfileStoreLive } from 'alchemy/Auth/Profile';
import * as DeployRetry from 'alchemy/DeployRetry';
import * as Provider from 'alchemy/Provider';
import * as Digest from 'effect/crypto/Digest';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import { Retry } from 'shoemaker-alchemy/distilled-grafana';

import { AlertRule, AlertRuleProvider } from './alert-rule.ts';
import { GrafanaAuth } from './auth-provider.ts';
import { ContactPoint, ContactPointProvider } from './contact-point.ts';
import * as Credentials from './credentials.ts';
import { Dashboard, DashboardProvider } from './dashboard.ts';
import {
  type DataSourceApi,
  DataSource,
  DataSourceProvider,
} from './data-source.ts';
import { Folder, FolderProvider } from './folder.ts';
import {
  NotificationPolicy,
  NotificationPolicyProvider,
} from './notification-policy.ts';

export class Providers extends Provider.ProviderCollection<Providers>()(
  'Grafana',
) {}

export type ProviderRequirements = Layer.Services<ReturnType<typeof providers>>;

export interface ProvidersOptions {
  /**
   * Which of Grafana's APIs `Grafana.DataSource` writes through (see
   * `DataSourceApi`). `auto` when absent.
   */
  dataSources?: DataSourceApi | undefined;
}

/**
 * Grafana resource providers, logging in with `GRAFANA_URL` and
 * `GRAFANA_TOKEN` (and `GRAFANA_NAMESPACE`, when it isn't `default`) or the
 * alchemy profile's Grafana login (`alchemy profile edit --add Grafana`).
 */
export const providers = (options: ProvidersOptions = {}) =>
  Layer.effect(
    Providers,
    Provider.collection([
      AlertRule,
      ContactPoint,
      Dashboard,
      DataSource,
      Folder,
      NotificationPolicy,
    ]),
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        AlertRuleProvider(),
        ContactPointProvider(),
        DashboardProvider(),
        DataSourceProvider({ api: options.dataSources }),
        FolderProvider(),
        NotificationPolicyProvider(),
      ),
    ),
    Layer.provideMerge(Layer.succeed(Retry.Retry, DeployRetry.policy)),
    Layer.provideMerge(Digest.layerWebCrypto),
    Layer.provideMerge(Credentials.fromAuthProvider()),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(GrafanaAuth),
    Layer.provideMerge(ProfileStoreLive),
    Layer.provideMerge(CredentialsStoreLive),
    // oxlint-disable-next-line effect-failures/no-effect-or-die -- Alchemy's Stack takes providers that cannot fail, and the profile stores fail reading from disk.
    Layer.orDie,
  );
