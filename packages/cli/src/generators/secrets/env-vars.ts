import { Array as Arr, Option, Order, pipe } from 'effect';

import type { Aggregate } from '../../engine/types.ts';
import type { EnvVar } from './model.ts';

export const STAGES = ['development', 'staging', 'production'] as const;

// The environment flag every manager keys off: varlock's `@currentEnv` and the
// secretspec profile defaults.
export const appEnvVar: EnvVar = {
  key: 'APP_ENV',
  description:
    'Deployment stage this process runs as; selects per-stage env files and profiles',
  required: false,
  sensitive: false,
  default: 'development',
  type: `enum(${Arr.join(STAGES, ', ')})`,
};

// APP_ENV first, then every contributed var by key. A generator that declares
// APP_ENV itself replaces the base definition.
export const allEnvVars = (aggregate: Aggregate): ReadonlyArray<EnvVar> => {
  const contributed = Arr.filter(aggregate.env, (v) => v.key !== appEnvVar.key);
  const override = pipe(
    Arr.findFirst(aggregate.env, (v) => v.key === appEnvVar.key),
    Option.getOrElse(() => appEnvVar),
  );
  return [
    override,
    ...Arr.sort(
      contributed,
      Order.mapInput(Order.String, (v: EnvVar) => v.key),
    ),
  ];
};

// Appended to a manager's Infisical setup comment when the repo deploys with
// alchemy, whose stacks read the same project themselves.
export const ALCHEMY_SECRETS_NOTE = `
# With alchemy, deploys don't read this file: the stacks load the same
# Infisical project themselves (stacks/infisical.ts). These values serve the
# processes that run here.`;
