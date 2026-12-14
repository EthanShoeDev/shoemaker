#!/usr/bin/env bun
import * as Domain from '@alchemy.run/domain';
import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Config, Effect, Layer, String } from 'effect';
import { Command } from 'effect/cli';
import { FetchHttpClient } from 'effect/http';

import { board } from './board.ts';

/** The deployed board's Api, from `BOARD_URL` (the Worker's URL). */
const BoardProtocol = Layer.unwrap(
  Config.String('BOARD_URL').pipe(
    Effect.map((url) =>
      Domain.protocolHttp(`${String.replace(url, /\/$/, '')}/api`),
    ),
  ),
).pipe(Layer.provide(FetchHttpClient.layer));

Command.run(board, { version: '1.0.0' }).pipe(
  Effect.provide([BoardProtocol, BunServices.layer]),
  // A command answers once the views have applied it, so the next call reads it.
  Effect.provideService(Domain.DefaultConsistency, 'strong'),
  BunRuntime.runMain,
);
