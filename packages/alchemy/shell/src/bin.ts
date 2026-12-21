#!/usr/bin/env bun
import * as Alchemist from 'alchemy/Alchemist';
import * as Effect from 'effect/Effect';

import packageJson from '../../package.json' with { type: 'json' };
import { runCli } from './cli.ts';

const exitCode = await Effect.runPromise(
  runCli(process.argv.slice(2), { version: packageJson.version }).pipe(
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- the program's entry point; not runMain, whose SIGINT handler would interrupt the run instead of leaving the signal to the child
    Effect.provide(Alchemist.layer()),
    Effect.scoped,
  ),
);

process.exit(exitCode);
