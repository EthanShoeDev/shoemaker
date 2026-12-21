#!/usr/bin/env bun
import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Effect, References } from 'effect';
import { Command } from 'effect/cli';

import { spanoptic } from './cli.ts';

Command.run(spanoptic, { version: '0.0.1' }).pipe(
  // Effect logs would paint over the TUI; traceVisualize captures its own.
  Effect.provideService(References.MinimumLogLevel, 'None'),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
);
