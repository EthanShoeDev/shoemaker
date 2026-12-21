import { Retry } from '@distilled.cloud/forgejo/Retry';
import { CredentialsStoreLive } from 'alchemy/Auth/Credentials';
import { ProfileStoreLive } from 'alchemy/Auth/Profile';
import * as DeployRetry from 'alchemy/DeployRetry';
import * as Provider from 'alchemy/Provider';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import { GiteaAuth } from './auth-provider.ts';
import * as Credentials from './credentials.ts';
import { Secret, SecretProvider } from './secret.ts';
import { Variable, VariableProvider } from './variable.ts';

export class Providers extends Provider.ProviderCollection<Providers>()(
  'Gitea',
) {}

export type ProviderRequirements = Layer.Services<ReturnType<typeof providers>>;

/**
 * Gitea resource providers, logging in with `GITEA_URL` and `GITEA_TOKEN` or
 * the alchemy profile's Gitea login (`alchemy profile edit --add Gitea`).
 */
// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's providers() API: matches every package, and can take options later
export const providers = () =>
  Layer.effect(Providers, Provider.collection([Secret, Variable])).pipe(
    Layer.provide(Layer.mergeAll(SecretProvider(), VariableProvider())),
    Layer.provideMerge(Layer.succeed(Retry, DeployRetry.policy)),
    Layer.provideMerge(Credentials.fromAuthProvider()),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(GiteaAuth),
    Layer.provideMerge(ProfileStoreLive),
    Layer.provideMerge(CredentialsStoreLive),
    // oxlint-disable-next-line effect-failures/no-effect-or-die -- Alchemy's Stack takes providers that cannot fail, and the profile stores fail reading from disk.
    Layer.orDie,
  );
