import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';

import { execute, facts, StepFailed, type StepPolicy } from '../recipe.ts';
import { makeAptStep } from './apt.ts';
import { makeDnfStep } from './dnf.ts';

export interface PackageInput {
  /** Exact package names as the host's package manager knows them. */
  packages: string | ReadonlyArray<string>;
  /** @default "present" */
  state?: 'present' | 'absent' | 'latest' | undefined;
  /** Refresh a stale apt index first. `dnf` refreshes its metadata itself. */
  update?: boolean | undefined;
  notify?: ReadonlyArray<string> | undefined;
  policy?: StepPolicy | undefined;
}

/**
 * Packages through whichever package manager the host has (`apt` or `dnf`).
 * Use `apt` or `dnf` directly for manager-specific options.
 */
const pkg = (input: PackageInput) =>
  Effect.gen(function* () {
    const { pkgManager, distroId } = yield* facts;

    if (pkgManager === 'apt') return yield* execute(makeAptStep(input));

    if (pkgManager === 'dnf') return yield* execute(makeDnfStep(input));

    return yield* StepFailed.make({
      message: `package: no supported package manager (apt or dnf) on ${distroId || 'this host'}`,
      kind: 'package',
      step: Arr.join([input.packages].flat(), ' '),
    });
  });

export { pkg as package };
