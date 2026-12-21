import { NodeServices } from '@effect/platform-node';
import { assert, expect, layer } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Redacted from 'effect/Redacted';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Sink from 'effect/Sink';
import * as Stream from 'effect/Stream';

import * as Ssh from '../ssh/src/index.ts';

const Json = Schema.fromJsonString(Schema.Unknown);

const describe = layer(NodeServices.layer);

interface Call {
  bin: string;
  args: ReadonlyArray<string>;
  stdin: string | undefined;
  env: Record<string, string | Redacted.Redacted | undefined> | undefined;
}

interface Answer {
  code?: number;
  stdout?: string;
  stderr?: string;
}

/**
 * What the remote shell prints for a command that wrote `stdout` and exited
 * `code`.
 */
const reported = (code: number, stdout = '', options?: { sudo?: boolean }) =>
  `${options?.sudo === true ? '__alchemy_ssh_sudo\n' : ''}${stdout}\n__alchemy_ssh_rc=${code}\n`;

/**
 * An `ssh`/`scp` stand-in that records every invocation and answers from
 * `respond`.
 */
const fakeSsh = (respond: (call: Call) => Answer = () => ({})) => {
  const calls: Call[] = [];
  const encode = (text: string) => new TextEncoder().encode(text);

  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      if (!ChildProcess.isStandardCommand(command)) {
        return yield* Effect.die('the client spawns no pipes');
      }

      const input = command.options.stdin;

      const stdin = Stream.isStream(input)
        ? yield* input.pipe(Stream.decodeText, Stream.mkString)
        : undefined;

      const call = {
        bin: command.command,
        args: Arr.map(command.args, (word) =>
          Redacted.isRedacted(word) ? Redacted.value(word) : word,
        ),
        stdin,
        env: command.options.env,
      };

      calls.push(call);
      const answer = respond(call);

      return ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(1),
        exitCode: Effect.succeed(
          ChildProcessSpawner.ExitCode(answer.code ?? 0),
        ),
        exitStatus: Effect.succeed({
          _tag: 'Exited',
          code: ChildProcessSpawner.ExitCode(answer.code ?? 0),
        }),
        isRunning: Effect.succeed(false),
        kill: () => Effect.void,
        stdin: Sink.drain,
        stdout: Stream.make(encode(answer.stdout ?? '')),
        stderr: Stream.make(encode(answer.stderr ?? '')),
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        unref: Effect.succeed(Effect.void),
      });
    }),
  );

  return {
    calls,
    layer: Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, spawner),
  };
};

/** A call's arguments as one line. */
const line = (call: Call | undefined) => Arr.join(call?.args ?? [], ' ');

const connect = (options?: Partial<Ssh.ConnectOptions>) =>
  Ssh.connect({ host: '203.0.113.5', user: 'ubuntu', ...options });

describe('Ssh.Client', (it) => {
  it.effect("returns the remote exit code instead of ssh's", () =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({ stdout: reported(3, 'out') }));

      const result = yield* Effect.gen(function* () {
        const client = yield* connect();

        return yield* client.exec('false', { cwd: '/srv' });
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      expect(result).toEqual({ code: 3, stdout: 'out', stderr: '' });
      const [call] = fake.calls;
      expect(call?.bin).toBe('ssh');
      expect(call?.args).toContain('BatchMode=yes');
      expect(call?.args).toContain('StrictHostKeyChecking=accept-new');
      expect(call?.args.slice(-3)).toEqual([
        'ubuntu@203.0.113.5',
        '--',
        Ssh.remoteScript('false', { cwd: '/srv' }),
      ]);
    }),
  );

  it.effect('classifies a session that never reached the remote shell', () =>
    Effect.gen(function* () {
      const failure = (stderr: string) => {
        const fake = fakeSsh(() => ({ code: 255, stderr }));

        return Effect.gen(function* () {
          const client = yield* connect();

          return yield* Effect.flip(client.exec('true'));
        }).pipe(Effect.scoped, Effect.provide(fake.layer));
      };

      const denied = yield* failure(
        'ubuntu@203.0.113.5: Permission denied (publickey).',
      );

      expect(denied._tag).toBe(
        'shoemaker-alchemy/ssh/src/errors/AuthenticationFailed',
      );
      const mismatched = yield* failure('Host key verification failed.');
      expect(mismatched._tag).toBe(
        'shoemaker-alchemy/ssh/src/errors/HostKeyMismatch',
      );

      const refused = yield* failure(
        'ssh: connect to host 203.0.113.5: Connection refused',
      );

      expect(refused._tag).toBe(
        'shoemaker-alchemy/ssh/src/errors/ConnectionLost',
      );
    }),
  );

  it.effect('tells a refused sudo apart from the command failing', () =>
    Effect.gen(function* () {
      const run = (answer: Answer) => {
        const fake = fakeSsh(() => answer);

        return Effect.gen(function* () {
          const client = yield* connect();

          return yield* Effect.result(client.exec('id -u', { sudo: true }));
        }).pipe(Effect.scoped, Effect.provide(fake.layer));
      };

      const ran = yield* run({ stdout: reported(1, '0', { sudo: true }) });
      expect(ran).toEqual(Result.succeed({ code: 1, stdout: '0', stderr: '' }));

      const refused = yield* run({
        stdout: reported(1),
        stderr: 'sudo: a password is required\n',
      });

      assert.isTrue(
        Result.isFailure(refused) &&
          Predicate.isTagged(
            refused.failure,
            'shoemaker-alchemy/ssh/src/errors/SudoRefused',
          ),
      );
    }),
  );

  it.effect('keeps Redacted env values out of errors', () =>
    Effect.gen(function* () {
      const secret = 'hunter2-sentinel';
      const fake = fakeSsh(() => ({ code: 255, stderr: `echo ${secret}` }));

      const error = yield* Effect.gen(function* () {
        const client = yield* connect();

        return yield* Effect.flip(
          client.exec('deploy', { env: { TOKEN: Redacted.make(secret) } }),
        );
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      // Sent over stdin, never on a command line.
      expect(line(fake.calls[0])).not.toContain(secret);
      expect(fake.calls[0]?.stdin).toBe(`export TOKEN=${secret}\n`);
      expect(error.message).not.toContain(secret);
      const stored = yield* Schema.encodeEffect(Json)(error);
      expect(stored).not.toContain(secret);
    }),
  );

  it.effect(
    "sends the sudo password as stdin's first line, ahead of env and input",
    () =>
      Effect.gen(function* () {
        const password = 'sudo-password-sentinel';

        const fake = fakeSsh(() => ({
          code: 255,
          stderr: `sudo: ${password}`,
        }));

        const error = yield* Effect.gen(function* () {
          const client = yield* connect({
            sudoPassword: Redacted.make(password),
          });

          return yield* Effect.flip(
            client.exec('cat', { sudo: true, env: { A: '1' }, stdin: 'body' }),
          );
        }).pipe(Effect.scoped, Effect.provide(fake.layer));

        expect(fake.calls[0]?.stdin).toBe(`${password}\nexport A=1\nbody`);
        expect(fake.calls[0]?.args.at(-1)).toContain("sudo -k -S -p '' -H ");
        expect(line(fake.calls[0])).not.toContain(password);
        expect(error.message).not.toContain(password);
      }),
  );

  it.effect('keeps sudo -n and stdin as they are without a sudo password', () =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({
        stdout: reported(0, '', { sudo: true }),
      }));

      yield* Effect.gen(function* () {
        const client = yield* connect({
          sudoPassword: Redacted.make('unused'),
        });

        yield* client.exec('true', { stdin: 'body' });
      }).pipe(Effect.scoped, Effect.provide(fake.layer));
      yield* Effect.gen(function* () {
        const client = yield* connect();
        yield* client.exec('true', { sudo: true });
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      expect(fake.calls[0]?.stdin).toBe('body');
      expect(fake.calls[1]?.args.at(-1)).toContain('sudo -n -H ');
    }),
  );

  it.effect(
    'logs in with a password through askpass, never on the command line',
    () =>
      Effect.gen(function* () {
        const password = 'login-password-sentinel';
        const fake = fakeSsh(() => ({ stdout: reported(0) }));
        yield* Effect.gen(function* () {
          const client = yield* connect({ password: Redacted.make(password) });
          yield* client.exec('true');
        }).pipe(Effect.scoped, Effect.provide(fake.layer));

        const [call] = fake.calls;
        expect(call?.args).toContain('BatchMode=no');
        expect(call?.args).not.toContain('BatchMode=yes');
        expect(line(call)).not.toContain(password);
        expect(call?.env?.SSH_ASKPASS_REQUIRE).toBe('force');
        expect(call?.env?.SSH_ASKPASS).toMatch(/alchemy-ssh-.*\/askpass$/);
        const sent = call?.env?.ALCHEMY_SSH_PASSWORD;
        assert(sent !== undefined && Redacted.isRedacted(sent));
        expect(Redacted.value(sent)).toBe(password);
      }),
  );

  it.effect('offers only the given private key', () =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({ stdout: reported(0) }));
      yield* Effect.gen(function* () {
        const client = yield* connect({
          privateKey: Redacted.make('-----BEGIN KEY-----'),
          port: 2222,
        });

        yield* client.exec('true');
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      const args = fake.calls[0]?.args ?? [];
      expect(args[args.indexOf('-i') + 1]).toMatch(/alchemy-ssh-.*\/id$/);
      expect(args).toContain('IdentitiesOnly=yes');
      expect(args.slice(args.indexOf('-p'), args.indexOf('-p') + 2)).toEqual([
        '-p',
        '2222',
      ]);
    }),
  );

  it.effect('uploads bytes after creating the remote directory', () =>
    Effect.gen(function* () {
      const fake = fakeSsh(({ bin }) =>
        bin === 'ssh' ? { stdout: reported(0) } : {},
      );

      yield* Effect.gen(function* () {
        const client = yield* connect();
        yield* client.upload(new TextEncoder().encode('hi'), '/opt/app/env');
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      expect(Arr.map(fake.calls, (call) => call.bin)).toEqual(['ssh', 'scp']);
      expect(fake.calls[0]?.args.at(-1)).toBe(
        Ssh.remoteScript('mkdir -p /opt/app'),
      );
      expect(fake.calls[1]?.args.at(-1)).toBe(
        'ubuntu@203.0.113.5:/opt/app/env',
      );
      expect(fake.calls[1]?.args).toContain('-P');
    }),
  );

  it.effect('waitForSsh does not retry an authentication failure', () =>
    Effect.gen(function* () {
      const fake = fakeSsh(() => ({
        code: 255,
        stderr: 'Permission denied (publickey).',
      }));

      const error = yield* Effect.gen(function* () {
        const client = yield* connect();

        return yield* Effect.flip(
          Ssh.waitForSsh(client, {
            timeout: '1 minute',
            interval: '1 millis',
          }),
        );
      }).pipe(Effect.scoped, Effect.provide(fake.layer));

      expect(error._tag).toBe(
        'shoemaker-alchemy/ssh/src/errors/AuthenticationFailed',
      );
      expect(fake.calls).toHaveLength(1);
    }),
  );
});
