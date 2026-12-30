import { Array } from 'effect';

import {
  AlchemyProvider,
  type DeployTarget,
  type GitHubCi,
  type ShoemakerConfig,
} from '../../config/schema.ts';

// The fixed stages the scripts and the deploy workflow use.
export const PROD_STAGE = 'prod';
export const DEV_STAGE = 'dev';

// Where the apps deploy: `none` without alchemy, or when the Stack holds only
// resources added by hand.
export const deployTarget = (config: ShoemakerConfig): DeployTarget =>
  config.infra.kind === 'alchemy' ? config.infra.deploy : 'none';

// A deploy from GitHub Actions, when the config asks for one and can run it
// (validation rejects the rest): its settings, the cloud it deploys to and its
// state. Undefined for Gitea, which gets none of the files this turns on.
export const ciDeploy = (config: ShoemakerConfig) =>
  config.infra.kind === 'alchemy' &&
  config.infra.ci !== undefined &&
  config.infra.ci.forge !== 'gitea' &&
  config.infra.deploy !== 'none' &&
  config.infra.state !== 'local'
    ? {
        ci: config.infra.ci,
        cloud: config.infra.deploy,
        state: config.infra.state,
      }
    : undefined;

export type CiDeploy = NonNullable<ReturnType<typeof ciDeploy>>;

// The repo on GitHub, `owner/name`: the one CI deploys from, when it is there.
export const githubRepository = (config: ShoemakerConfig) =>
  ciDeploy(config)?.ci.repository ?? `EthanShoeDev/${config.name}`;

export const previewsOn = (ci: GitHubCi) => ci.previews !== false;

// Providers the Stack registers: the deploy target's, any listed, and GitHub
// when previews post their URLs on the pull request.
export const alchemyProviders = (config: ShoemakerConfig) => {
  if (config.infra.kind !== 'alchemy') return [];
  const { deploy, providers = [] } = config.infra;
  const deployment = ciDeploy(config);
  const comments = deployment !== undefined && previewsOn(deployment.ci);

  return Array.filter(
    AlchemyProvider.literals,
    (provider) =>
      provider === deploy ||
      providers.includes(provider) ||
      (comments && provider === 'github'),
  );
};
