import { NodeServices } from '@effect/platform-node';
import { assert, expect, layer } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

import * as Ssh from '../ssh/src/index.ts';
import { fakeSsh, reported } from './fake-ssh-process.ts';

const describe = layer(NodeServices.layer);

const device = { host: '203.0.113.5', user: 'root' };

const PASSWORD = 'login-password-sentinel';
const SUDO_PASSWORD = 'sudo-password-sentinel';

/** A provider that counts the reads of each name. */
const countedConfig = (values: Record<string, string>) => {
  const reads: string[] = [];
  const source = ConfigProvider.fromUnknown(values);

  return {
    reads,
    layer: Layer.succeed(
      ConfigProvider.ConfigProvider,
      ConfigProvider.make((path) => {
        reads.push(Arr.join(Arr.map(path, String), '.'));

        return source.load(path);
      }),
    ),
  };
};

describe('Ssh.connectPerCall', (it) => {
  it.effect('reads each password once, on the first call', () =>
    Effect.gen(function* () {
      const fake = fakeSsh((call) => ({
        stdout: reported(0, '', { sudo: call.stdin !== undefined }),
      }));

      const config = countedConfig({
        LOGIN: PASSWORD,
        SUDO: SUDO_PASSWORD,
      });

      // The provider is there only while it is built.
      const session = yield* Ssh.connectPerCall({
        ...device,
        password: Config.Redacted('LOGIN'),
        sudoPassword: Config.Redacted('SUDO'),
      }).pipe(Effect.provide([fake.layer, config.layer]));

      expect(config.reads).toEqual([]);

      yield* Effect.all(
        [
          session.exec('a', { sudo: true }),
          session.exec('b'),
          session.run('c'),
        ],
        { concurrency: 'unbounded' },
      );

      expect(Arr.filter(config.reads, (name) => name === 'LOGIN')).toHaveLength(
        1,
      );
      expect(Arr.filter(config.reads, (name) => name === 'SUDO')).toHaveLength(
        1,
      );
      expect(
        Arr.map(fake.calls, (call) => {
          const sent = call.env?.ALCHEMY_SSH_PASSWORD;

          return Redacted.isRedacted(sent) ? Redacted.value(sent) : sent;
        }),
      ).toEqual([PASSWORD, PASSWORD, PASSWORD]);
      expect(
        Arr.filter(fake.calls, (call) => call.stdin === `${SUDO_PASSWORD}\n`),
      ).toHaveLength(1);
    }),
  );

  it.effect('builds without the password, and fails the first call', () =>
    Effect.gen(function* () {
      const fake = fakeSsh();

      const session = yield* Ssh.connectPerCall({
        ...device,
        password: Config.Redacted('LOGIN'),
      }).pipe(Effect.provide([fake.layer, countedConfig({}).layer]));

      const error = yield* Effect.flip(session.exec('true'));
      expect(error._tag).toBe('ConfigError');
      expect(fake.calls).toEqual([]);
    }),
  );

  it.effect('opens a new session for every call', () =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({ stdout: reported(0) }));

      const session = yield* Ssh.connectPerCall({
        ...device,
        password: Config.succeed(Redacted.make(PASSWORD)),
      }).pipe(Effect.provide(fake.layer));

      yield* session.exec('a');
      yield* session.exec('b');

      // Each session has a temp directory of its own.
      const [first, second] = Arr.map(
        fake.calls,
        (call) => call.env?.SSH_ASKPASS,
      );

      assert(first !== undefined && second !== undefined);
      expect(first).not.toBe(second);
      expect(Arr.join(fake.calls[0]?.args ?? [], ' ')).not.toContain(
        'ControlMaster',
      );
    }),
  );

  /** How many of five concurrent calls connect while none has finished. */
  const connected = (maxConnections: number | undefined, expected: number) =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({ stdout: reported(0) }));
      const reached = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      let open = 0;
      let most = 0;

      const held = ChildProcessSpawner.ChildProcessSpawner.pipe(
        Effect.map((spawner) =>
          ChildProcessSpawner.make((command) =>
            Effect.acquireRelease(
              Effect.sync(() => {
                open += 1;
                most = Math.max(most, open);
              }),
              () =>
                Effect.sync(() => {
                  open -= 1;
                }),
            ).pipe(
              Effect.tap(() =>
                open === expected
                  ? Deferred.succeed(reached, undefined)
                  : Effect.void,
              ),
              Effect.tap(() => Deferred.await(release)),
              Effect.andThen(spawner.spawn(command)),
            ),
          ),
        ),
        Layer.effect(ChildProcessSpawner.ChildProcessSpawner),
        Layer.provide(fake.layer),
      );

      const session = yield* Ssh.connectPerCall({
        ...device,
        maxConnections,
      }).pipe(Effect.provide(held));

      const calls = yield* Effect.forEach(
        Arr.range(1, 5),
        (n) => session.exec(`echo ${n}`),
        { concurrency: 'unbounded' },
      ).pipe(Effect.forkChild);

      yield* Deferred.await(reached);
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(calls);
      expect(fake.calls).toHaveLength(5);

      return most;
    });

  it.effect('keeps to maxConnections, and has no limit without it', () =>
    Effect.gen(function* () {
      const capped = yield* connected(3, 3);
      expect(capped).toBe(3);

      const unlimited = yield* connected(undefined, 5);
      expect(unlimited).toBe(5);
    }),
  );

  it.effect('exec returns a non-zero exit, and run fails with it', () =>
    Effect.gen(function* () {
      const token = 'env-token-sentinel';

      const fake = fakeSsh((call) =>
        call.args.at(-1) === Ssh.remoteScript('good')
          ? { stdout: reported(0, 'out') }
          : { stdout: reported(4, 'partial'), stderr: `no ${token}\n` },
      );

      const session = yield* Ssh.connectPerCall(device).pipe(
        Effect.provide(fake.layer),
      );

      const out = yield* session.run('good');
      expect(out).toBe('out');

      const returned = yield* session.exec('bad');
      expect(returned).toEqual({
        code: 4,
        stdout: 'partial',
        stderr: `no ${token}\n`,
      });

      const error = yield* Effect.flip(
        session.run(`bad ${token}`, { env: { TOKEN: Redacted.make(token) } }),
      );

      assert(Schema.is(Ssh.CommandFailed)(error));
      expect(error.code).toBe(4);
      expect(error.command).toBe('bad [REDACTED]');
      expect(error.stderr).toBe('no [REDACTED]\n');
      expect(error.message).toBe('`bad [REDACTED]` exited 4: no [REDACTED]');
    }),
  );
});
