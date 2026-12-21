import { Effect, String } from 'effect';

import { fail, globAll, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

// A repo deploys with one alchemy profile (infra.profile), and its stacks
// refuse any other at import (infra/profile.ts, which sync rewrites). The
// stacks are seeds sync never rewrites, so a repo from an older shoemaker
// calls the guard only once someone follows the changeset's steps.

const STACKS = ['alchemy.run.ts', 'infra/**/*.run.ts'];

const UNSET_PROFILE = 'alchemyProfile: string | undefined = undefined';

const GUARD_CALL = 'Effect.runSync(refuseOtherProfiles)';

const STEPS =
  "follow the shoemaker changeset's steps: import { refuseOtherProfiles } from infra/profile.ts, run it with Effect.runSync(refuseOtherProfiles) before the Stack, and delete any hand-written profile guard";

export const alchemyProfile: DoctorCheck = {
  id: 'alchemy-profile',
  description:
    'The repo names the alchemy profile it deploys with, and every stack refuses any other',
  run: Effect.fnUntraced(function* (repo) {
    if (
      !(yield* repo.exists('shoemaker.config.ts')) ||
      !(yield* repo.exists('alchemy.run.ts'))
    ) {
      return [];
    }

    const findings: Array<Finding> = [];
    const module = yield* repo.read('infra/profile.ts');

    if (module === undefined || String.includes(UNSET_PROFILE)(module)) {
      findings.push(
        fail(
          'infra.profile is unset, so alchemy deploys with whichever profile the shell selects',
          {
            path: 'shoemaker.config.ts',
            fix: 'set infra.profile to the alchemy profile this repo deploys with (`personal` for a side project), then run `shoemaker sync`',
          },
        ),
      );
    }

    const stacks = yield* globAll(repo, STACKS);

    yield* Effect.forEach(
      stacks,
      Effect.fnUntraced(function* (stack) {
        const source = yield* repo.read(stack);

        if (source === undefined) return;
        findings.push(
          String.includes(GUARD_CALL)(source)
            ? pass(`${stack} refuses other alchemy profiles`, stack)
            : fail(`${stack} does not refuse other alchemy profiles`, {
                path: stack,
                fix: STEPS,
              }),
        );
      }),
      { concurrency: 1, discard: true },
    );

    return findings;
  }),
};
