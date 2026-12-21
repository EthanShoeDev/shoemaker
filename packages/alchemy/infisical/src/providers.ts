import { InfisicalAuth } from '@alchemy.run/infisical/AuthProvider';
import * as Credentials from '@alchemy.run/infisical/Credentials';
import { CredentialsStoreLive } from 'alchemy/Auth/Credentials';
import { ProfileStoreLive } from 'alchemy/Auth/Profile';
import * as Provider from 'alchemy/Provider';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import { Folder, FolderProvider } from './folder.ts';
import { Project, ProjectProvider } from './project.ts';

// Upstream's collection is keyed "Infisical"; two collections under one key
// would shadow each other, and a stack merges both.
export class Providers extends Provider.ProviderCollection<Providers>()(
  'shoemaker-alchemy/Infisical',
) {}

export type ProviderRequirements = Layer.Services<ReturnType<typeof providers>>;

/** Infisical resource providers, logging in as `@alchemy.run/infisical` does. */
// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's providers() API: matches every package, and can take options later
export const providers = () =>
  Layer.effect(Providers, Provider.collection([Project, Folder])).pipe(
    Layer.provide(Layer.mergeAll(ProjectProvider(), FolderProvider())),
    Layer.provideMerge(Credentials.fromAuthProvider()),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(InfisicalAuth),
    Layer.provideMerge(ProfileStoreLive),
    Layer.provideMerge(CredentialsStoreLive),
    // oxlint-disable-next-line effect-failures/no-effect-or-die -- Alchemy's Stack takes providers that cannot fail, and the profile stores fail reading from disk.
    Layer.orDie,
  );
