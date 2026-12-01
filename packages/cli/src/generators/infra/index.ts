import type { Generator } from '../../engine/types.ts';
import { alchemyInfra } from './alchemy.ts';
import { deployWorkflowGenerator } from './deploy-workflow.ts';
import { githubStack } from './github-stack.ts';
import { infisicalModules } from './infisical.ts';

export const infraGenerators: ReadonlyArray<Generator> = [
  alchemyInfra,
  infisicalModules,
  githubStack,
  deployWorkflowGenerator,
];
