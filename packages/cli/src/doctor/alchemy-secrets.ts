import { Effect, String as Str } from 'effect';

import { fail, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

// With alchemy and a secrets manager, the stacks read Infisical themselves
// (stacks/infisical.ts, which sync rewrites) and CI logs in with GitHub's
// OIDC token. alchemy.run.ts and stacks/github.ts are seeds sync never
// rewrites, so a repo from an older shoemaker keeps loading deploy secrets
// through the secrets manager, or keeps the Infisical client secret in
// GitHub, until someone follows the changeset's steps.

const MIGRATION =
  "follow the shoemaker changeset that moved alchemy's secrets to @alchemy.run/infisical";

const UNSET_PROJECT = 'INFISICAL_PROJECT: string | undefined = undefined';

export const alchemySecrets: DoctorCheck = {
  id: 'alchemy-secrets',
  description:
    'The alchemy stacks read Infisical themselves, and GitHub holds no Infisical credential',
  run: Effect.fnUntraced(function* (repo) {
    const stack = yield* repo.read('alchemy.run.ts');
    const managed =
      (yield* repo.exists('.env.schema')) ||
      (yield* repo.exists('secretspec.toml'));
    if (stack === undefined || !managed) return [];
    const findings: Array<Finding> = [];
    if (
      !Str.includes('stageSecrets')(stack) &&
      !Str.includes('Infisical.Secrets(')(stack)
    ) {
      findings.push(
        fail('alchemy.run.ts loads no secrets from Infisical', {
          path: 'alchemy.run.ts',
          fix: `set \`secrets: stageSecrets\` (from ./stacks/infisical.ts); ${MIGRATION}`,
        }),
      );
    }
    const modules = yield* repo.read('stacks/infisical.ts');
    if (modules === undefined || Str.includes(UNSET_PROJECT)(modules)) {
      findings.push(
        fail('infra.infisicalProject is unset', {
          path: 'shoemaker.config.ts',
          fix: "set infra.infisicalProject to the Infisical project's UUID, then run `shoemaker sync`",
        }),
      );
    }
    const github = (yield* repo.read('stacks/github.ts')) ?? '';
    if (Str.includes('INFISICAL_CLIENT_SECRET')(github)) {
      findings.push(
        fail(
          'stacks/github.ts copies the Infisical client secret into GitHub',
          {
            path: 'stacks/github.ts',
            fix: `create the CI identity with Infisical.ProjectIdentity instead; ${MIGRATION}`,
          },
        ),
      );
    }
    return findings.length === 0
      ? [pass('the alchemy stacks read Infisical themselves')]
      : findings;
  }),
};
