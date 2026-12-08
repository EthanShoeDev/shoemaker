import type { Generator } from '../../engine/types.ts';
import { alchemyInfra } from './alchemy.ts';
import { deployWorkflowGenerator } from './deploy-workflow.ts';
import { githubStack } from './github-stack.ts';
import { infisicalModules } from './infisical.ts';
import { profileModule } from './profile.ts';

export const infraGenerators: ReadonlyArray<Generator> = [
  alchemyInfra,
  infisicalModules,
  profileModule,
  githubStack,
  deployWorkflowGenerator,
];
