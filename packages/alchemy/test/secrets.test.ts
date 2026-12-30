import { assert, describe, it } from '@effect/vitest';
import * as Alchemist from 'alchemy/Alchemist';
import * as Arr from 'effect/Array';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Formatter from 'effect/Formatter';
import * as Option from 'effect/Option';
import * as Path from 'effect/Path';
import * as Redacted from 'effect/Redacted';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { Secret, SecretCheck } from '../secrets/src/index.ts';

const P12 = Secret.redacted('MAC_SIGNING_P12_BASE64', {
  description: 'Developer ID certificate, base64 .p12',
  stages: ['prod'],
});

const Account = Secret.string('STEAM_BUILD_ACCOUNT', {
  description: 'steamcmd login',
});

const DatabaseUrl = Secret.string('DATABASE_URL', {
  description: 'Postgres connection',
  schema: Schema.URLFromString,
});

const Webhook = Secret.optional(
  Secret.redacted('DISCORD_WEBHOOK_URL', { description: 'Build notices' }),
);

const withEnv =
  (env: Record<string, string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provide(
      effect,
      ConfigProvider.layer(
        ConfigProvider.fromEnv({ env, preserveEmptyStrings: true }),
      ),
    );

describe('Secret', () => {
  it.effect(
    'reads a redacted and a plain value by yielding the definition',
    () =>
      Effect.gen(function* () {
        const p12 = yield* P12;
        const account = yield* Account;
        assert.strictEqual(Redacted.value(p12), 'cert');
        assert.strictEqual(account, 'builder');
        assert.strictEqual(P12[Secret.TypeId].name, 'MAC_SIGNING_P12_BASE64');
        assert.deepStrictEqual(P12[Secret.TypeId].stages, ['prod']);
        assert.strictEqual(Account[Secret.TypeId].filledBy, 'person');
        assert.strictEqual(Secret.nameOf(Account), Account[Secret.TypeId].name);
      }).pipe(
        withEnv({
          MAC_SIGNING_P12_BASE64: 'cert',
          STEAM_BUILD_ACCOUNT: 'builder',
        }),
      ),
  );

  it.effect('fails an empty value as a missing one would', () =>
    Effect.gen(function* () {
      const result = yield* Effect.result(Account);
      assert.isTrue(Result.isFailure(result));
    }).pipe(withEnv({ STEAM_BUILD_ACCOUNT: '' })),
  );

  it.effect('reads an unset optional value as none', () =>
    Effect.gen(function* () {
      const webhook = yield* Webhook;
      assert.isTrue(Option.isNone(webhook));
      assert.isTrue(Webhook[Secret.TypeId].optional);
    }).pipe(withEnv({})),
  );

  it.effect('applies a custom schema when reading', () =>
    Effect.gen(function* () {
      const url = yield* DatabaseUrl;
      assert.strictEqual(url.hostname, 'db.example');
    }).pipe(withEnv({ DATABASE_URL: 'postgres://db.example/app' })),
  );
});

describe('Secret.all', () => {
  it('collects every exported definition, sorted by name', () => {
    const collection = Secret.all([
      { P12, Account, notASecret: 3 },
      { Webhook },
    ]);

    assert.deepStrictEqual(
      Arr.map(collection.definitions, (definition) => definition.name),
      ['DISCORD_WEBHOOK_URL', 'MAC_SIGNING_P12_BASE64', 'STEAM_BUILD_ACCOUNT'],
    );
    assert.deepStrictEqual(collection.duplicates, []);
    assert.isTrue(Secret.isCollection(collection));
  });

  it('reports two definitions of one name, and not one definition seen twice', () => {
    const Again = Secret.string('STEAM_BUILD_ACCOUNT', {
      description: 'again',
    });

    const collection = Secret.all([{ Account }, { Again }, { Account }]);
    assert.deepStrictEqual(collection.duplicates, [
      { name: 'STEAM_BUILD_ACCOUNT', exports: ['Account', 'Again'] },
    ]);
  });
});

describe('SecretCheck', () => {
  const definitions = Secret.all([
    { P12, Account, DatabaseUrl, Webhook },
  ]).definitions;

  it.effect(
    'classifies present, missing, empty, invalid and unset values',
    () =>
      Effect.gen(function* () {
        const findings = yield* SecretCheck.checkAll(
          definitions,
          {
            MAC_SIGNING_P12_BASE64: '',
            DATABASE_URL: 'not a url MARKER123',
            STEAM_BUILD_ACCOUNT: 'builder',
          },
          'prod',
        );

        const statuses = Arr.map(findings, (finding) => [
          finding.definition.name,
          finding.status,
          SecretCheck.isFailure(finding),
        ]);

        assert.deepStrictEqual(statuses, [
          ['DATABASE_URL', 'invalid', true],
          ['DISCORD_WEBHOOK_URL', 'unset', false],
          ['MAC_SIGNING_P12_BASE64', 'empty', true],
          ['STEAM_BUILD_ACCOUNT', 'present', false],
        ]);
      }),
  );

  it.effect('reports the rule an invalid value breaks without the value', () =>
    Effect.gen(function* () {
      const [finding] = yield* SecretCheck.checkAll(
        [DatabaseUrl[Secret.TypeId]],
        { DATABASE_URL: 'not a url MARKER123' },
        'prod',
      );

      assert.match(finding?.reason ?? '', /Expected a valid URL/u);
      assert.notInclude(finding?.reason ?? '', 'MARKER123');
    }),
  );

  it('redacts a value a custom message repeats', () => {
    const reason = SecretCheck.describeIssue(
      'Expected sk_ prefix, got "MARKER123"\n  at ["X"]',
      'MARKER123',
    );

    assert.strictEqual(reason, 'Expected sk_ prefix, got "<redacted>"');
  });

  it('redacts a multi-line value a custom message repeats', () => {
    const raw = '-----BEGIN KEY-----\nMARKER123\n-----END KEY-----';

    assert.strictEqual(
      SecretCheck.describeIssue(`Bad key ${raw}\n  at ["X"]`, raw),
      'Bad key <redacted>',
    );
    assert.strictEqual(
      SecretCheck.describeIssue(`Bad key ${Formatter.format(raw)}`, raw),
      'Bad key "<redacted>"',
    );
  });

  it.effect('skips a definition whose stages exclude the stage', () =>
    Effect.gen(function* () {
      const findings = yield* SecretCheck.checkAll(
        definitions,
        { STEAM_BUILD_ACCOUNT: 'builder', DATABASE_URL: 'postgres://x/y' },
        'dev_alice',
      );

      assert.isFalse(
        Arr.some(
          findings,
          (finding) => finding.definition.name === 'MAC_SIGNING_P12_BASE64',
        ),
      );
      assert.isFalse(Arr.some(findings, SecretCheck.isFailure));
    }),
  );

  it.effect('reports a missing value', () =>
    Effect.gen(function* () {
      const [finding] = yield* SecretCheck.checkAll(
        [Account[Secret.TypeId]],
        {},
        'prod',
      );

      assert.strictEqual(finding?.status, 'missing');
    }),
  );
});

describe('shoemaker-alchemy/secrets', () => {
  it.effect('imports only effect, so Worker bundles can use it', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = path.resolve(import.meta.dirname, '../secrets/src');
      const files = yield* fs.readDirectory(dir);
      const specifiers: Array<string> = [];

      for (const file of files) {
        const text = yield* fs.readFileString(path.join(dir, file));

        for (const match of Str.matchAll(/from\s+['"]([^'"]+)['"]/gu)(text)) {
          if (match[1] !== undefined) specifiers.push(match[1]);
        }
      }

      const outside = Arr.filter(
        specifiers,
        (specifier) =>
          !Str.startsWith('./')(specifier) &&
          !Str.startsWith('effect/')(specifier),
      );

      assert.deepStrictEqual(outside, []);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});
