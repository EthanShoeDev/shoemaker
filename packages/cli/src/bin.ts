#!/usr/bin/env bun
import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Effect, Stdio } from 'effect';

import { runShoemaker } from './commands/index.ts';

Stdio.Stdio.pipe(
  Effect.flatMap(({ args }) => args),
  Effect.flatMap(runShoemaker),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
);
