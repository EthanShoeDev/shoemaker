import type { Generator, Renderer } from '../engine/types.ts';
import { appGenerators } from './apps/index.ts';
import { infraGenerators } from './infra/index.ts';
import { openspecGenerator } from './openspec/index.ts';
import { rootGenerators, rootRenderers } from './root/index.ts';
import { skillsGenerator } from './skills/index.ts';
import {
  taskRunnerGenerators,
  taskRunnerRenderers,
} from './task-runner/index.ts';
import { wikiGenerator } from './wiki/index.ts';

export const generators: ReadonlyArray<Generator> = [
  ...rootGenerators,
  ...taskRunnerGenerators,
  ...appGenerators,
  ...infraGenerators,
  openspecGenerator,
  skillsGenerator,
  wikiGenerator,
];

export const renderers: ReadonlyArray<Renderer> = [
  ...rootRenderers,
  ...taskRunnerRenderers,
];
