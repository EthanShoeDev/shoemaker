import { BunServices } from '@effect/platform-bun';
import { Array, Effect, Record, Schema } from 'effect';

import type { DoctorCheck } from '../../src/doctor/types.ts';
import { renderJson } from '../../src/engine/json.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';

// Fixture files from JSON values, each written the way shoemaker writes JSON.
export const jsonFiles = (files: Readonly<Record<string, Schema.Json>>) =>
  Effect.all(Record.map(files, renderJson), { concurrency: 1 });

// A memory repo has no folder for a tool to run in; the few checks that ask
// one (the compiler) get the real spawner and report it missing.
export const runCheck = (
  check: DoctorCheck,
  files: Readonly<Record<string, string>>,
) => check.run(makeMemoryRepo(files)).pipe(Effect.provide(BunServices.layer));

export const failures = (
  check: DoctorCheck,
  files: Readonly<Record<string, string>>,
) =>
  runCheck(check, files).pipe(
    Effect.map((findings) => Array.filter(findings, (f) => !f.ok)),
  );
