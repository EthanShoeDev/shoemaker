/**
 * Demo of spanoptic - TUI trace visualizer for Effect programs.
 *
 * Run with: bun run --filter shoemaker-spanoptic demo
 */

import { BunRuntime } from '@effect/platform-bun';
import { Console, Effect } from 'effect';

import { demoProgram } from '../src/demo-program.ts';
import { traceVisualize } from '../src/index.ts';

traceVisualize(demoProgram, { serviceName: 'trace-demo' }).pipe(
  Effect.tap((result) => Console.log('\nResult:', result)),
  BunRuntime.runMain,
);
