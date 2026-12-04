import { Effect } from 'effect';

import { fail, globAll, listSome, pass } from './shared.ts';
import type { DoctorCheck } from './types.ts';

// Stack files moved from `stacks/` to `infra/`. Sync writes the owned ones in
// their new place and leaves the old copies as orphans; the seeds
// (`stacks/github.ts`, the import in `alchemy.run.ts`) move only by the
// changeset's steps, so a half-moved repo would still deploy the old files.
// A repo without alchemy.run.ts may use stacks/ for something else.
export const infraFolder: DoctorCheck = {
  id: 'infra-folder',
  description: 'Stack files live in infra/, not stacks/',
  run: Effect.fnUntraced(function* (repo) {
    if (!(yield* repo.exists('alchemy.run.ts'))) return [];
    const leftover = yield* globAll(repo, ['stacks/**']);
    return leftover.length === 0
      ? [pass('no stacks/ folder')]
      : [
          fail(`stacks/ still holds ${listSome(leftover, 5)}`, {
            path: 'stacks/',
            fix: "follow the shoemaker changeset's steps: git mv stacks/github.ts infra/github.ts, import ./infra/infisical.ts in alchemy.run.ts, move any other stack file, delete the orphaned stacks/ copies, then run `bun run shoemaker:sync`",
          }),
        ];
  }),
};
