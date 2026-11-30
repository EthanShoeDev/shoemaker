import { Array as Arr } from 'effect';

import type {
  AlchemyProvider,
  DeployTarget,
  InfraCi,
  ShoemakerConfig,
} from '../../config/schema.ts';

// Package order, so generated imports are already sorted.
export const PROVIDERS: ReadonlyArray<AlchemyProvider> = [
  'aws',
  'cloudflare',
  'github',
];

// The fixed stages the scripts and the deploy workflow use.
export const PROD_STAGE = 'prod';
export const DEV_STAGE = 'dev';

// Where the apps deploy: `none` without alchemy, or when the Stack holds only
// resources added by hand.
export const deployTarget = (config: ShoemakerConfig): DeployTarget =>
  config.infra.kind === 'alchemy' ? config.infra.deploy : 'none';

// A CI deploy, when the config asks for one and can run it (validation
// rejects the rest): its settings, the cloud it deploys to and its state.
export const ciDeploy = (config: ShoemakerConfig) =>
  config.infra.kind === 'alchemy' &&
  config.infra.ci !== undefined &&
  config.infra.deploy !== 'none' &&
  config.infra.state !== 'local'
    ? {
        ci: config.infra.ci,
        cloud: config.infra.deploy,
        state: config.infra.state,
      }
    : undefined;

export type CiDeploy = NonNullable<ReturnType<typeof ciDeploy>>;

export const previewsOn = (ci: InfraCi) => ci.previews !== false;

// Providers the Stack registers: the deploy target's, any listed, and GitHub
// when previews post their URLs on the pull request.
export const alchemyProviders = (config: ShoemakerConfig) => {
  if (config.infra.kind !== 'alchemy') return [];
  const { deploy, providers = [] } = config.infra;
  const deployment = ciDeploy(config);
  const comments = deployment !== undefined && previewsOn(deployment.ci);
  return Arr.filter(
    PROVIDERS,
    (provider) =>
      provider === deploy ||
      providers.includes(provider) ||
      (comments && provider === 'github'),
  );
};
