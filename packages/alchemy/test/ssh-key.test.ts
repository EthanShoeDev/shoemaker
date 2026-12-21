import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as KeyFormat from 'effect/crypto/KeyFormat';
import * as SecureRandom from 'effect/crypto/SecureRandom';
import * as Signature from 'effect/crypto/Signature';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as FileSystem from 'effect/FileSystem';
import * as Layer from 'effect/Layer';
import * as Path from 'effect/Path';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Str from 'effect/String';

import * as Ssh from '../ssh/src/index.ts';

const crypto = Signature.layerWebCrypto.pipe(
  Layer.provide(SecureRandom.layerWebCrypto),
);

/** An ed25519 pair in the PEMs Alchemy.KeyPair writes: PKCS#8 and SPKI. */
const keyPairPems = Effect.gen(function* () {
  const signature = yield* Signature.Signature;
  const pair = yield* signature.generateKeyPair(Signature.ed25519);

  const privateKey = yield* KeyFormat.encode(
    KeyFormat.pem(KeyFormat.pkcs8),
    pair.privateKey,
  );

  const publicKey = yield* KeyFormat.encode(
    KeyFormat.pem(KeyFormat.spki),
    pair.publicKey,
  );

  return { privateKey, publicKey };
});

/** What OpenSSH itself reads from a key file: its public key. */
const sshKeygenPublic = Effect.fn(function* (privateKey: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* fs.makeTempDirectoryScoped();
  const file = path.join(dir, 'id');
  yield* fs.writeFileString(file, privateKey, { mode: 0o600 });
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const line = yield* spawner.string(
    ChildProcess.make('ssh-keygen', ['-y', '-f', file]),
  );

  return Str.trim(line);
}, Effect.scoped);

const sshKeygenAvailable = await Effect.runPromise(
  ChildProcessSpawner.ChildProcessSpawner.pipe(
    Effect.flatMap((spawner) =>
      spawner.string(ChildProcess.make('ssh-keygen', ['-?'])),
    ),
    Effect.as(true),
    Effect.orElseSucceed(() => false),
    Effect.provide(NodeServices.layer),
  ),
);

describe('Ssh keys from Alchemy.KeyPair', () => {
  it.effect(
    'leaves an authorized_keys line and an OpenSSH key as they are',
    () =>
      Effect.gen(function* () {
        const line = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample user@host';
        const publicKey = yield* Ssh.openSshPublicKey(line);
        expect(publicKey).toBe(line);

        const file =
          '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----\n';

        const privateKey = yield* Ssh.openSshPrivateKey(file);
        expect(privateKey).toBe(file);
      }),
  );

  it.effect.skipIf(!sshKeygenAvailable)(
    'turns the PEMs into a key file ssh reads and its authorized_keys line',
    () =>
      Effect.gen(function* () {
        const pem = yield* keyPairPems;
        const privateKey = yield* Ssh.openSshPrivateKey(pem.privateKey);
        const authorized = yield* Ssh.openSshPublicKey(pem.publicKey);

        expect(privateKey).toMatch(/^-----BEGIN OPENSSH PRIVATE KEY-----\n/);
        expect(authorized).toMatch(/^ssh-ed25519 AAAA/);
        const derived = yield* sshKeygenPublic(privateKey);
        expect(derived).toBe(authorized);
      }).pipe(Effect.provide([crypto, NodeServices.layer])),
  );

  it.effect('refuses a PEM that is not ed25519', () =>
    Effect.gen(function* () {
      const signature = yield* Signature.Signature;
      const pair = yield* signature.generateKeyPair(Signature.ecdsaP256);

      const privateKey = yield* KeyFormat.encode(
        KeyFormat.pem(KeyFormat.pkcs8),
        pair.privateKey,
      );

      const publicKey = yield* KeyFormat.encode(
        KeyFormat.pem(KeyFormat.spki),
        pair.publicKey,
      );

      const error = yield* Effect.flip(Ssh.openSshPrivateKey(privateKey));
      expect(error).toBeInstanceOf(Ssh.InvalidKey);
      // Made for Output.mapEffect, so it dies rather than fails.
      const exit = yield* Effect.exit(Ssh.openSshPublicKey(publicKey));
      expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
    }).pipe(Effect.provide(crypto)),
  );
});
