import { Retry } from "@distilled.cloud/forgejo/Retry";
import { CredentialsStoreLive } from "alchemy/Auth/Credentials";
import { ProfileStoreLive } from "alchemy/Auth/Profile";
import * as DeployRetry from "alchemy/DeployRetry";
import * as Provider from "alchemy/Provider";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import { GiteaAuth } from "./AuthProvider.ts";
import * as Credentials from "./Credentials.ts";
import { Secret, SecretProvider } from "./Secret.ts";
import { Variable, VariableProvider } from "./Variable.ts";

export class Providers extends Provider.ProviderCollection<Providers>()("Gitea") {}

export type ProviderRequirements = Layer.Services<ReturnType<typeof providers>>;

/**
 * Gitea resource providers, logging in with `GITEA_URL` and `GITEA_TOKEN` or
 * the alchemy profile's Gitea login (`alchemy profile edit --add Gitea`).
 */
export const providers = () =>
  Layer.effect(Providers, Provider.collection([Secret, Variable])).pipe(
    Layer.provide(Layer.mergeAll(SecretProvider(), VariableProvider())),
    Layer.provideMerge(Layer.succeed(Retry, DeployRetry.policy)),
    Layer.provideMerge(Credentials.fromAuthProvider()),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(GiteaAuth),
    Layer.provideMerge(ProfileStoreLive),
    Layer.provideMerge(CredentialsStoreLive),
    Layer.orDie,
  );
