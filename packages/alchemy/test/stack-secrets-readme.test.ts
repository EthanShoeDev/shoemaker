import { fileURLToPath } from 'node:url';

import { assert, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Redacted from 'effect/Redacted';

import { StackSecrets } from '../stack-secrets/src/index.ts';
import {
  DatabaseUrl,
  PackageToken as PackageRegistryToken,
  SigningKey as MacSigningP12,
} from './fixtures/stage-stack.ts';

// The packages/alchemy README's examples, built but not run, so a change to
// the API fails typecheck here before it leaves the README wrong.
describe('README examples', () => {
  it('build', () => {
    const release = Effect.gen(function* () {
      const token = yield* PackageRegistryToken;
      const p12 = yield* MacSigningP12;

      return [Redacted.value(token).length, Redacted.value(p12).length];
    });

    const program = release.pipe(
      Effect.provide(
        StackSecrets.layer({
          stage: 'prod',
          require: [MacSigningP12, PackageRegistryToken],
          entrypoint: fileURLToPath(
            new URL('../alchemy.run.ts', import.meta.url),
          ),
        }),
      ),
    );

    const copy = Effect.gen(function* () {
      const from = yield* DatabaseUrl.pipe(StackSecrets.at('prod'));
      const to = yield* DatabaseUrl.pipe(StackSecrets.at('staging'));

      return [from, to];
    }).pipe(Effect.provide(StackSecrets.loader()));

    assert.isTrue(Effect.isEffect(program));
    assert.isTrue(Effect.isEffect(copy));
  });
});
