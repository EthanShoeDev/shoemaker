import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { provideFreshArtifactStore } from 'alchemy/Artifacts';
import { AuthProviders } from 'alchemy/Auth/AuthProvider';
import * as Deploy from 'alchemy/Deploy';
import * as Drift from 'alchemy/Drift';
import { layerNonInteractive } from 'alchemy/Interaction';
import { KeyPair } from 'alchemy/KeyPair';
import * as Output from 'alchemy/Output';
import * as Provider from 'alchemy/Provider';
import { make as makeStack } from 'alchemy/Stack';
import { inMemoryState } from 'alchemy/State';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import * as Str from 'effect/String';

import * as Ssh from '../ssh/src/index.ts';
import { docker, dockerAvailable } from './docker.ts';
import { Sandbox } from './fixtures/ssh-recipe/recipe.ts';

const FIXTURES = `${import.meta.dirname}/fixtures`;
const PASSWORD = 'password-sentinel';

const providers = Ssh.providers().pipe(Layer.provideMerge(NodeServices.layer));

/**
 * An sshd container for `distro`, removed with the scope. It accepts
 * `publicKey` as user `alchemy` (passwordless sudo) and, on ubuntu, a
 * password as user `asker` (sudo asks for it). Returns its host port.
 */
const sandbox = Effect.fn(function* (
  distro: 'ubuntu' | 'fedora',
  publicKey: string,
) {
  const image = `shoemaker-alchemy-test-sshd-${distro}`;
  yield* docker('build', '-q', '-t', image, `${FIXTURES}/ssh-${distro}`);

  const id = yield* docker(
    'run',
    '-d',
    '--rm',
    '-e',
    `AUTHORIZED_KEY=${publicKey}`,
    '-e',
    `ASKER_PASSWORD=${PASSWORD}`,
    '-p',
    '127.0.0.1::22',
    image,
  ).pipe(Effect.map(Str.trim));

  yield* Effect.addFinalizer(() => docker('rm', '-f', id).pipe(Effect.ignore));
  const mapped = yield* docker('port', id, '22').pipe(Effect.map(Str.trim));

  return Number(
    Arr.lastNonEmpty(Str.split(Arr.headNonEmpty(Str.split(mapped, '\n')), ':')),
  );
});

/** Deploys and drift checks of one stack, sharing one in-memory state. */
const stack = Effect.gen(function* () {
  const services = yield* Layer.build(
    Layer.mergeAll(
      inMemoryState(),
      layerNonInteractive(),
      Layer.succeed(AuthProviders, {}),
    ),
  );

  const name = 'ssh';
  const stage = 'test';

  return {
    deploy: <A>(
      program: Effect.Effect<
        A,
        never,
        Provider.Provider<Ssh.Provision> | Provider.Provider<KeyPair>
      >,
    ) =>
      Deploy.deploy({
        stage,
        stack: makeStack({
          name,
          providers,
          state: Layer.succeedContext(services),
        })(program),
      }).pipe(provideFreshArtifactStore, Effect.provide(services)),
    drift: (repair = false) =>
      (repair ? Drift.repair : Drift.detect)({ name, stage }).pipe(
        Effect.provide([providers, Layer.succeedContext(services)]),
        Effect.map((result) => result.resources.Recipe),
      ),
  };
});

describe('Ssh.Provision', () => {
  it.effect('lists nothing: a host is not listable', () =>
    Effect.gen(function* () {
      const provider = yield* Provider.findProvider(Ssh.Provision);
      const listed = yield* provider.list();
      expect(listed).toEqual([]);
    }).pipe(Effect.provide(providers)),
  );

  it.effect(
    'passes by alchemy unsafe nuke: a host has nothing to tear down',
    () =>
      Effect.gen(function* () {
        const provider = yield* Provider.findProvider(Ssh.Provision);
        expect(provider.nuke).toEqual({ skip: true });
      }).pipe(Effect.provide(providers)),
  );

  it.effect('fails the read of a row whose recipe module was removed', () =>
    Effect.gen(function* () {
      const provider = yield* Provider.findProvider(Ssh.Provision);

      if (provider.read === undefined) {
        return yield* Effect.die('Ssh.Provision has no read');
      }

      // Returning nothing would tell drift the host is gone and recreate it;
      // a failure is reported on this row alone.
      const error = yield* Effect.flip(
        provider.read({
          id: 'Recipe',
          fqn: 'Recipe',
          instanceId: 'instance',
          // Props read back from state carry no recipe: it is code.
          // SAFETY: read checks `olds.recipe` with isRecipe and, without one,
          // loads the recipe `output` recorded, as for any state read back.
          olds: {
            host: '127.0.0.1',
            user: 'alchemy',
            vars: {},
          } as Ssh.ProvisionProps,
          output: {
            recipe: { name: 'removed', path: 'removed/recipe.ts' },
            hash: 'hash',
            pending: [],
          },
        }),
      );

      expect(error).toBeInstanceOf(Ssh.RecipeNotFound);
    }).pipe(
      Effect.provide(providers),
      // The module loads, but no longer exports the recipe.
      Effect.provideService(Ssh.RecipeLoader, {
        import: () => Promise.resolve({}),
      }),
    ),
  );

  it.effect('re-runs on every deploy with memo: false', () =>
    Effect.gen(function* () {
      const provider = yield* Provider.findProvider(Ssh.Provision);

      // Decided before the recipe is located, so none is needed here.
      // SAFETY: with memo: false, diff returns before it reads `recipe`.
      const props = {
        host: '127.0.0.1',
        user: 'alchemy',
        vars: {},
        memo: false,
      } as Ssh.ProvisionProps;

      if (provider.diff === undefined) {
        return yield* Effect.die('Ssh.Provision has no diff');
      }

      const diff = yield* provider.diff({
        id: 'Recipe',
        fqn: 'Recipe',
        instanceId: 'instance',
        olds: props,
        news: props,
        oldBindings: [],
        newBindings: [],
        output: {
          recipe: {
            name: 'sandbox',
            path: 'test/fixtures/ssh-recipe/recipe.ts',
          },
          hash: undefined,
          pending: [],
        },
      });

      expect(diff).toEqual({ action: 'update' });
    }).pipe(Effect.provide(providers)),
  );
});

// Concurrent: each test has a container of its own and mostly waits on it.
describe
  .skipIf(!dockerAvailable)
  .concurrent('Ssh.Provision, with Docker', () => {
    for (const distro of ['ubuntu', 'fedora'] as const) {
      it.live(
        `converges a ${distro} host, detects drift, and re-runs on changed vars`,
        () =>
          Effect.gen(function* () {
            const token = Redacted.make('token-sentinel');
            const { deploy, drift } = yield* stack;
            // The key as a stack makes one: Alchemy.KeyPair's PEMs, passed as
            // they are, with the public one made an authorized_keys line.
            const key = yield* deploy(KeyPair('Key'));
            const authorized = yield* Ssh.openSshPublicKey(key.publicKey);
            const port = yield* sandbox(distro, authorized);

            const provision = (greeting: string) =>
              deploy(
                Effect.gen(function* () {
                  const pair = yield* KeyPair('Key');

                  return yield* Ssh.Provision('Recipe', {
                    host: '127.0.0.1',
                    port,
                    user: 'alchemy',
                    privateKey: pair.privateKey,
                    // A fresh container has a fresh host key; keep the
                    // developer's known_hosts out of it.
                    hostKeyPolicy: 'off',
                    recipe: Sandbox,
                    vars: {
                      greeting,
                      token,
                      publicKey: pair.publicKey.pipe(
                        Output.mapEffect(Ssh.openSshPublicKey),
                      ),
                    },
                  });
                }),
              );

            // One session for out-of-band checks, as root.
            const sh = (command: string) =>
              Effect.gen(function* () {
                const client = yield* Ssh.connect({
                  host: '127.0.0.1',
                  port,
                  user: 'alchemy',
                  privateKey: key.privateKey,
                  hostKeyPolicy: 'off',
                });

                return (yield* client.exec(command, { sudo: true })).stdout;
              }).pipe(Effect.scoped);

            const expectHost = (command: string, stdout: string) =>
              Effect.map(sh(command), (actual) => {
                expect(actual).toBe(stdout);
              });

            const first = yield* provision('hello');
            expect(first?.pending).toEqual([]);

            yield* expectHost('cat /srv/app/greeting', 'hello\n');
            yield* expectHost('stat -c %a /srv/app/token', '600\n');
            yield* expectHost('git -C /srv/checkout describe --tags', 'v1\n');
            yield* expectHost('wc -l < /srv/app/greeted', '1\n');

            // Every step converged: a dry run from state finds nothing to do.
            const clean = yield* drift();
            expect(clean?.action).toBe('unchanged');

            // A change on the host is drift, with the handler a repair notifies.
            yield* sh('echo tampered > /srv/app/greeting');
            const tampered = yield* drift();
            expect(tampered).toMatchObject({
              action: 'drifted',
              attr: {
                pending: ['file[/srv/app/greeting]', 'handler[greeted]'],
              },
            });

            // Same recipe, same vars: the deploy is a noop and never opens a
            // session, so the tampered file is left as it is.
            yield* provision('hello');
            yield* expectHost('cat /srv/app/greeting', 'tampered\n');

            // Repairing reloads the recipe from state and converges the host.
            const repaired = yield* drift(true);
            expect(repaired?.action).toBe('repaired');
            yield* expectHost('cat /srv/app/greeting', 'hello\n');
            yield* expectHost('wc -l < /srv/app/greeted', '2\n');

            // A changed var re-runs the recipe.
            const changed = yield* provision('bonjour');
            expect(changed?.pending).toEqual([]);
            yield* expectHost('cat /srv/app/greeting', 'bonjour\n');
            yield* expectHost('wc -l < /srv/app/greeted', '3\n');
          }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
        { timeout: 300_000 },
      );
    }

    it.live(
      'logs in with a password, and runs sudo for a user whose sudo always asks',
      () =>
        Effect.gen(function* () {
          // Password login only: no key is authorized.
          const port = yield* sandbox('ubuntu', '');
          const password = Redacted.make(PASSWORD);

          const login = {
            host: '127.0.0.1',
            port,
            user: 'asker',
            password,
            hostKeyPolicy: 'off',
          } as const;

          const client = yield* Ssh.connect({
            ...login,
            sudoPassword: password,
          });

          yield* Ssh.waitForSsh(client, { timeout: '30 seconds' });

          const asRoot = yield* client.exec('id -u', { sudo: true });
          expect(asRoot).toEqual({ code: 0, stdout: '0\n', stderr: '' });

          // sudo reads only the password line, so the rest reaches the command.
          const piped = yield* client.exec('cat', {
            sudo: true,
            stdin: 'hi\n',
          });

          expect(piped.stdout).toBe('hi\n');

          const plain = yield* Ssh.connect(login);

          const refused = yield* Effect.flip(
            plain.exec('id -u', { sudo: true }),
          );

          expect(refused).toBeInstanceOf(Ssh.SudoRefused);
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
      { timeout: 300_000 },
    );
  });
