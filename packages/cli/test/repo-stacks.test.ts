import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  ProfileStoreLive,
  SuppressMissingProviderConfig,
} from 'alchemy/Auth/Profile';
import {
  Array,
  Cause,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Option,
  Path,
  Predicate,
  Record,
  String,
} from 'effect';
import { SecureRandom } from 'effect/crypto';

import { accountRefusal } from '../../../alchemy.account.ts';
import { ACTIONS_SECRETS } from '../../../infra/actions-secrets.ts';
import { infisicalGuard } from '../../../infra/infisical-guard.ts';
import { stackSecrets } from '../../../infra/infisical.ts';
import { undeclaredSecrets } from '../../../scripts/lib/actions-secrets.ts';
import { repoRoot } from '../../../scripts/lib/packages.ts';
import { formatContent } from '../src/engine/format.ts';
import { guardSource } from '../src/generators/infra/infisical.ts';

// This repo's own stacks (alchemy.run.ts, infra/github.run.ts): typechecked by
// the root checks and never run here, so their guards are tested directly.

describe("this repo's account guard", () => {
  const refuses = (
    env: Readonly<Record<string, string>>,
    args: ReadonlyArray<string> = [],
  ) => Option.isSome(accountRefusal(env, ['bun', 'alchemy', ...args]));

  it('refuses any profile but personal', () => {
    assert.isTrue(refuses({}));
    assert.isTrue(refuses({ ALCHEMY_PROFILE: 'work' }));
    assert.isTrue(
      refuses({ ALCHEMY_PROFILE: 'personal' }, ['--profile', 'work']),
    );
    assert.isTrue(refuses({}, ['--profile=work']));
  });

  it('passes the personal profile, from the flag or the environment', () => {
    assert.isFalse(refuses({}, ['deploy', '--profile', 'personal']));
    assert.isFalse(refuses({}, ['--profile=personal']));
    assert.isFalse(refuses({ ALCHEMY_PROFILE: 'personal' }));
  });

  it("passes in this repository's Actions only", () => {
    const actions = { CI: 'true', GITHUB_ACTIONS: 'true' };
    assert.isFalse(
      refuses({ ...actions, GITHUB_REPOSITORY: 'EthanShoeDev/shoemaker' }),
    );
    assert.isTrue(refuses({ ...actions, GITHUB_REPOSITORY: 'someone/fork' }));
  });
});

describe('Actions secrets are declared in code', () => {
  it.effect("passes this repo's workflows", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* repoRoot;
      const dir = path.join(root, '.github', 'workflows');
      const files = yield* fs.readDirectory(dir);

      const read = yield* Effect.forEach(
        files,
        (file) =>
          Effect.map(
            fs.readFileString(path.join(dir, file)),
            (text) => [file, text] as const,
          ),
        { concurrency: 'unbounded' },
      );

      const workflows = Record.fromEntries(read);
      assert.deepStrictEqual(undeclaredSecrets(workflows, ACTIONS_SECRETS), {});
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it('names an undeclared secret, in either expression form', () => {
    // A workflow expression, `${{ ... }}`.
    const expression = (inner: string) => `\${{ ${inner} }}`;

    const workflow = Array.join(
      [
        'env:',
        `  A: ${expression('secrets.RELEASE_TOKEN')}`,
        `  B: ${expression('secrets.NPM_TOKEN')}`,
        `  C: ${expression("secrets['DEPLOY_KEY']")}`,
        `  D: ${expression('secrets.GITHUB_TOKEN')}`,
      ],
      '\n',
    );

    assert.deepStrictEqual(
      undeclaredSecrets({ 'x.yml': workflow }, ACTIONS_SECRETS),
      { 'x.yml': ['DEPLOY_KEY', 'NPM_TOKEN'] },
    );
  });
});

// The guard's own behavior is tested against the generator's source
// (generators/infra/infisical-guard.test.ts); this repo's copy must stay it.
describe("this repo's Infisical guard", () => {
  it.effect("is the generator's guard", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* repoRoot;
      const file = path.join(root, 'infra', 'infisical-guard.ts');

      const below = (text: string, header: number) =>
        Array.join(Array.drop(String.split(text, '\n'), header), '\n');

      const generated = yield* formatContent(
        file,
        guardSource('shoemaker-monorepo'),
      );

      const copy = yield* fs.readFileString(file);
      assert.strictEqual(below(copy, 2), below(generated, 1));
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it('runs before any secret source', () => {
    assert.strictEqual(stackSecrets[0], infisicalGuard);
  });

  it.effect('fails without INFISICAL_DOMAIN, naming it', () =>
    Effect.gen(function* () {
      const names = [
        'CI',
        'INFISICAL_DOMAIN',
        'INFISICAL_API_URL',
        'INFISICAL_TOKEN',
        'INFISICAL_IDENTITY_ID',
      ];

      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const saved = Array.map(
            names,
            (name) => [name, process.env[name]] as const,
          );

          for (const name of names) Reflect.deleteProperty(process.env, name);

          return saved;
        }),
        (saved) =>
          Effect.sync(() => {
            for (const [name, value] of saved) {
              if (value !== undefined) process.env[name] = value;
            }
          }),
      );

      const exit = yield* infisicalGuard.pipe(
        Layer.provide(
          ProfileStoreLive.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
        ),
        Layer.build,
        Effect.provideService(SuppressMissingProviderConfig, false),
        Effect.exit,
      );

      assert.isTrue(Exit.isFailure(exit));

      if (Exit.isSuccess(exit)) return;
      const error = Cause.squash(exit.cause);
      assert.isTrue(
        Predicate.isTagged(
          error,
          'shoemaker-monorepo/infra/infisical-guard/InfisicalHostMismatch',
        ),
      );
      assert.include(globalThis.String(error), 'INFISICAL_DOMAIN');
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer)),
  );
});
