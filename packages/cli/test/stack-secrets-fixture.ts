import { Effect } from 'effect';

import { writeText } from './commands/helpers.ts';

// A repo's release-style script that reads prod's secrets in-process with
// shoemaker-alchemy/stack-secrets, for e2e to typecheck and lint. It is never
// run: that would need a live Infisical login.
const ROOT_SECRETS = `import { Secret } from 'shoemaker-alchemy/secrets';

export const PackageRegistryToken = Secret.redacted('PACKAGE_REGISTRY_TOKEN', {
  description: 'Package registry token for releases',
  stages: ['prod'],
});
`;

const STAGE_CHECK = `import { BunRuntime } from '@effect/platform-bun';
import { Effect, Redacted } from 'effect';
import { StackSecrets } from 'shoemaker-alchemy/stack-secrets';

import { PackageRegistryToken } from '../secrets.ts';

const release = Effect.gen(function* () {
  const token = yield* PackageRegistryToken;

  yield* Effect.log('release.token_read').pipe(
    Effect.annotateLogs({ length: Redacted.value(token).length }),
  );
});

BunRuntime.runMain(
  release.pipe(
    Effect.provide(
      StackSecrets.layer({ stage: 'prod', require: [PackageRegistryToken] }),
    ),
  ),
);
`;

// Root files, which the root knip entries (`*.ts`, `scripts/**/*.ts`) and
// tsconfig already cover. The script runs its Effect, so it sits where entry
// points do (effect-edges/effect-run-at-edges).
export const writeStackSecretsFixture = (dir: string) =>
  Effect.gen(function* () {
    yield* writeText(dir, 'secrets.ts', ROOT_SECRETS);
    yield* writeText(dir, 'scripts/stage-check.ts', STAGE_CHECK);
  });
