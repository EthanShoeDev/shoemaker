#!/usr/bin/env bun
import * as Alchemist from 'alchemy/Alchemist';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Runtime from 'effect/Runtime';
import * as Stdio from 'effect/Stdio';

import packageJson from '../../package.json' with { type: 'json' };
import { runCli } from './cli.ts';

// Not the platform's runMain: it interrupts the run on SIGINT and SIGTERM,
// which sends the child a second signal and loses its exit code. The run
// handles signals itself.
const runMain = Runtime.makeRunMain(({ fiber, teardown }) => {
  fiber.addObserver((exit) => {
    teardown(exit, (code) => process.exit(code));
  });
});

Stdio.Stdio.pipe(
  Effect.flatMap(({ args }) => args),
  Effect.flatMap((args) => runCli(args, { version: packageJson.version })),
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- the program's entry point; the rule only knows the platforms' runMain
  Effect.provide(Alchemist.layer()),
  Effect.scoped,
  runMain({
    teardown: (exit, onExit) => {
      if (Exit.isSuccess(exit)) onExit(Number(exit.value));
      else Runtime.defaultTeardown(exit, onExit);
    },
  }),
);
