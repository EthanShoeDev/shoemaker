import { Array, Effect, String } from 'effect';

import { fail, globAll, listSome, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

// Stack files moved from `stacks/` to `infra/`. Sync writes the owned ones in
// their new place and leaves the old copies as orphans; the seeds
// (`stacks/github.ts`, the import in `alchemy.run.ts`) move only by the
// changeset's steps, so a half-moved repo would still deploy the old files.
// A repo without alchemy.run.ts may use stacks/ for something else.
//
// In infra/, `.run.ts` marks the files alchemy deploys; the rest is code they
// share. knip and the alchemy-profile check find stacks by that name.
const STACK_EXPORT = /^export default (?:Alchemy\.)?Stack\(/mu;

export const infraFolder: DoctorCheck = {
  id: 'infra-folder',
  description:
    'Stack files live in infra/, not stacks/, and each stack is named *.run.ts',
  run: Effect.fnUntraced(function* (repo) {
    if (!(yield* repo.exists('alchemy.run.ts'))) return [];
    const findings: Array<Finding> = [];
    const leftover = yield* globAll(repo, ['stacks/**']);

    if (leftover.length > 0) {
      findings.push(
        fail(`stacks/ still holds ${listSome(leftover, 5)}`, {
          path: 'stacks/',
          fix: "follow the shoemaker changeset's steps: git mv stacks/github.ts infra/github.run.ts, import ./infra/infisical.ts in alchemy.run.ts, move any other stack file, delete the orphaned stacks/ copies, then run `bun run shoemaker:sync`",
        }),
      );
    }

    const sources = yield* globAll(repo, ['infra/**/*.ts']);

    yield* Effect.forEach(
      sources,
      Effect.fnUntraced(function* (path) {
        if (String.endsWith('.run.ts')(path)) return;

        if (!STACK_EXPORT.test((yield* repo.read(path)) ?? '')) return;
        const renamed = String.replace(/\.ts$/u, '.run.ts')(path);
        findings.push(
          fail(`${path} is a stack, but its name does not end in .run.ts`, {
            path,
            fix: `run \`git mv ${path} ${renamed}\`, update the scripts that pass it to --config, then run \`bun run shoemaker:sync\``,
          }),
        );
      }),
      { concurrency: 1, discard: true },
    );

    return Array.isReadonlyArrayNonEmpty(findings)
      ? findings
      : [pass('stacks are alchemy.run.ts and infra/**/*.run.ts')];
  }),
};
