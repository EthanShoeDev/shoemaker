import type { Generator } from '../../engine/types.ts';
import { effectApiGenerator } from './effect-api.ts';
import { effectCliGenerator } from './effect-cli.ts';
import { effectUiNativeGenerator } from './effect-ui-native.ts';
import { effectUiGenerator } from './effect-ui.ts';
import { releaseGenerator } from './expo-release.ts';
import { expoGenerator } from './expo.ts';
import { frontendGenerator } from './frontend.ts';
import { libraryGenerator } from './library.ts';
import { tanstackStartGenerator } from './tanstack-start.ts';
import { themeGenerator } from './theme.ts';

export const appGenerators: ReadonlyArray<Generator> = [
  tanstackStartGenerator,
  effectUiGenerator,
  expoGenerator,
  effectUiNativeGenerator,
  effectApiGenerator,
  effectCliGenerator,
  libraryGenerator,
  frontendGenerator,
  releaseGenerator,
  themeGenerator,
];
