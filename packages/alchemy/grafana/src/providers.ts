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
import { Folder, FolderProvider } from './folder.ts';
import {
  NotificationPolicy,
  NotificationPolicyProvider,
} from './notification-policy.ts';

export class Providers extends Provider.ProviderCollection<Providers>()(
  'Grafana',
) {}

export type ProviderRequirements = Layer.Services<ReturnType<typeof providers>>;

/**
 * Grafana resource providers, logging in with `GRAFANA_URL` and
 * `GRAFANA_TOKEN` (and `GRAFANA_NAMESPACE`, when it isn't `default`) or the
 * alchemy profile's Grafana login (`alchemy profile edit --add Grafana`).
 */
// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's providers() API: matches every package, and can take options later
export const providers = () =>
  Layer.effect(
    Providers,
    Provider.collection([
      AlertRule,
      ContactPoint,
      Dashboard,
      Folder,
      NotificationPolicy,
    ]),
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        AlertRuleProvider(),
        ContactPointProvider(),
        DashboardProvider(),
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
    Layer.orDie,
  );
