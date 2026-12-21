import * as Cloudflare from '@alchemy.run/cloudflare';
import { assert, describe, it } from '@effect/vitest';
import { Stage } from 'alchemy/Stage';
import { ConfigProvider, Effect, Exit } from 'effect';

import {
  accessOf,
  hostnameOf,
  sitePropsOf,
  Wiki,
  WikiAllowedEmails,
} from '../src/alchemy.ts';

const root = '/repo';

/** Runs `effect` with only `env` for config and `dev` as the stage. */
/** A provider collection with no provider: declaring any resource fails. */
const noProviders = {
  kind: 'ProviderCollection' as const,
  get: () => undefined,
  providers: {},
};

const withEnv =
  (env: Record<string, string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromEnv({ env }),
      ),
      Effect.provideService(Stage, 'dev'),
    );

describe('Wiki', () => {
  it('builds the host wiki and serves its files, its 404 page included', () => {
    assert.deepStrictEqual(
      sitePropsOf({ root, visibility: 'public' }, 'dev', undefined),
      {
        cwd: '/repo',
        command: 'bunx wiki build --out dist/wiki',
        outdir: '/repo/dist/wiki',
        assets: {
          htmlHandling: 'auto-trailing-slash',
          notFoundHandling: '404-page',
        },
      },
    );
  });

  it('passes the board app URL to the build', () => {
    const props = sitePropsOf(
      { root, boardAppUrl: 'https://board.example.com' },
      'dev',
      undefined,
    );

    assert.deepStrictEqual(props.env, {
      BOARD_APP_URL: 'https://board.example.com',
    });
  });

  it('lets only the allowed emails through a private wiki', () => {
    const props = sitePropsOf({ root }, 'dev', [
      'a@example.com',
      'b@example.com',
    ]);

    assert.deepStrictEqual(
      props.access,
      accessOf(['a@example.com', 'b@example.com']),
    );

    assert.deepStrictEqual(props.access?.policies[0]?.include, [
      { email: 'a@example.com' },
      { email: 'b@example.com' },
    ]);
  });

  it('binds the domain on prod and a subdomain of it elsewhere', () => {
    assert.strictEqual(
      hostnameOf('wiki.example.com', 'prod'),
      'wiki.example.com',
    );

    assert.strictEqual(
      hostnameOf('wiki.example.com', 'dev'),
      'dev.wiki.example.com',
    );

    assert.strictEqual(
      hostnameOf('wiki.example.com', 'dev_alice'),
      'dev-alice.wiki.example.com',
    );

    assert.strictEqual(
      sitePropsOf({ root, domain: 'wiki.example.com' }, 'pr-42', undefined)
        .domain,
      'pr-42.wiki.example.com',
    );
  });

  it.effect('reads the allow list as comma-separated emails', () =>
    Effect.gen(function* () {
      const emails = yield* WikiAllowedEmails.pipe(
        withEnv({ WIKI_ALLOWED_EMAILS: ' a@example.com, b@example.com ,' }),
      );

      assert.deepStrictEqual(emails, ['a@example.com', 'b@example.com']);
    }),
  );

  it.effect(
    'a private wiki without its allow list fails naming the secret, before any resource',
    () =>
      Effect.gen(function* () {
        const exit = yield* Wiki({ root }).pipe(
          Effect.provideService(Cloudflare.Providers, noProviders),
          withEnv({}),
          Effect.exit,
        );

        const failure = Exit.isFailure(exit)
          ? globalThis.String(exit.cause)
          : 'succeeded';

        assert.include(failure, 'WIKI_ALLOWED_EMAILS');
      }),
  );

  it.effect('an allow list without an email fails', () =>
    Effect.gen(function* () {
      const exit = yield* WikiAllowedEmails.pipe(
        withEnv({ WIKI_ALLOWED_EMAILS: 'not-an-email' }),
        Effect.exit,
      );

      assert.isTrue(Exit.isFailure(exit));
    }),
  );
});
