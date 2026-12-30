import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as Bytes from 'effect/Bytes';
import * as KeyFormat from 'effect/crypto/KeyFormat';
import * as Signature from 'effect/crypto/Signature';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Base64Url from 'effect/encoding/Base64Url';
import * as Num from 'effect/Number';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

/** A PEM key that is not ed25519, or not a key at all. */
export class InvalidKey extends Schema.TaggedError<
  InvalidKey,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/key/InvalidKey', { message: Schema.String }) {
  readonly [UserFacingError] = true;
}

const utf8 = new TextEncoder();
const EMPTY = new Uint8Array();

const u32be = (n: number) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, n);

  return bytes;
};

const sshString = (data: Uint8Array) =>
  Bytes.concat([u32be(data.length), data]);

const ALGORITHM = utf8.encode('ssh-ed25519');
const NONE = sshString(utf8.encode('none'));

const publicBlob = (publicRaw: Uint8Array) =>
  Bytes.concat([sshString(ALGORITHM), sshString(publicRaw)]);

// The `openssh-key-v1` format (OpenSSH's PROTOCOL.key), unencrypted.
const privateKeyFile = (publicRaw: Uint8Array, seed: Uint8Array) => {
  const check = u32be(0xa1b2c3d4);

  const inner = Bytes.concat([
    check,
    check,
    sshString(ALGORITHM),
    sshString(publicRaw),
    sshString(Bytes.concat([seed, publicRaw])),
    sshString(EMPTY),
  ]);

  const padding = Uint8Array.from(
    Arr.makeBy((8 - (inner.length % 8)) % 8, Num.increment),
  );

  const body = Bytes.concat([
    utf8.encode('openssh-key-v1\0'),
    NONE,
    NONE,
    sshString(EMPTY),
    u32be(1),
    sshString(publicBlob(publicRaw)),
    sshString(Bytes.concat([inner, padding])),
  ]);

  const b64 = Base64.encode(body);

  const wrapped = Str.match(b64, /.{1,70}/g).pipe(
    Option.map((lines) => Arr.join(lines, '\n')),
    Option.getOrElse(() => b64),
  );

  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrapped}\n-----END OPENSSH PRIVATE KEY-----\n`;
};

const isPem = (label: string) => (text: string) =>
  Str.startsWith(`-----BEGIN ${label}-----`)(Str.trim(text));

const notEd25519 = (what: string) => (cause: { readonly message: string }) =>
  InvalidKey.make({
    message: `${what} is a PEM but not an ed25519 key, which is what Alchemy.KeyPair makes by default: ${cause.message}`,
  });

/**
 * A private key as a file `ssh -i` reads: an ed25519 PKCS#8 PEM, as
 * `Alchemy.KeyPair` makes, becomes an OpenSSH key, since `ssh` on macOS
 * rejects the PEM. Any other key is returned as it is.
 */
export const openSshPrivateKey = Effect.fn('Ssh.openSshPrivateKey')(
  function* (privateKey: string) {
    if (!isPem('PRIVATE KEY')(privateKey)) return privateKey;

    const key = yield* KeyFormat.decodePrivate(
      KeyFormat.pem(KeyFormat.pkcs8),
      Signature.ed25519,
      privateKey,
    );

    const seed = yield* Signature.toBytes(key);
    // A private JWK carries the public key as `x`.
    const { x } = yield* KeyFormat.encode(KeyFormat.jwk, key);
    const publicRaw = yield* Effect.fromResult(Base64Url.decode(x ?? ''));

    return privateKeyFile(publicRaw, seed);
  },
  Effect.mapError(notEd25519('privateKey')),
);

/**
 * A public key as an `authorized_keys` line: an ed25519 SPKI PEM, as
 * `Alchemy.KeyPair` makes, becomes `ssh-ed25519 AAAA…`; a line is returned as
 * it is. Made for `Output.mapEffect`, so a PEM that is not ed25519 is a defect
 * in the stack rather than an error to handle.
 */
export const openSshPublicKey = Effect.fn('Ssh.openSshPublicKey')(
  function* (publicKey: string) {
    if (!isPem('PUBLIC KEY')(publicKey)) return publicKey;

    const key = yield* KeyFormat.decodePublic(
      KeyFormat.pem(KeyFormat.spki),
      Signature.ed25519,
      publicKey,
    );

    const raw = yield* Signature.toBytes(key);

    return `ssh-ed25519 ${Base64.encode(publicBlob(raw))}`;
  },
  Effect.mapError(notEd25519('publicKey')),
  // oxlint-disable-next-line effect-failures/no-effect-or-die -- Output.mapEffect takes an Effect that cannot fail, and this one is for it.
  Effect.orDie,
);
