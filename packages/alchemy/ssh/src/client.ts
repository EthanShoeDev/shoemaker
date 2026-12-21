import {
  collectRedactedSecrets,
  redactionMarker,
  redactText,
} from 'alchemy/Util/Redaction';
import * as Arr from 'effect/Array';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Option from 'effect/Option';
import * as Path from 'effect/Path';
import * as Predicate from 'effect/Predicate';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schedule from 'effect/Schedule';
import type * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import {
  AuthenticationFailed,
  ConnectionLost,
  ExecTimeout,
  HostKeyMismatch,
  InvalidEnvName,
  SpawnError,
  SudoRefused,
  TransferError,
  type ExecError,
  type SessionError,
} from './errors.ts';
import { quote } from './internal/quote.ts';
import { openSshPrivateKey } from './key.ts';

/**
 * - `strict` — the host must already be in `known_hosts`.
 * - `accept-new` — record an unknown host, refuse a changed key.
 * - `off` — no host-key checking at all.
 */
export type HostKeyPolicy = 'strict' | 'accept-new' | 'off';

export interface ConnectOptions {
  host: string;
  user: string;
  /** @default 22 */
  port?: number | undefined;
  /**
   * A private key `ssh` reads, or the ed25519 PKCS#8 PEM `Alchemy.KeyPair`
   * makes. When omitted, `ssh` uses the agent and the default identities.
   */
  privateKey?: Redacted.Redacted | undefined;
  /**
   * Offer only `privateKey` (`IdentitiesOnly=yes`).
   * @default true
   */
  identitiesOnly?: boolean | undefined;
  /** @default "accept-new" */
  hostKeyPolicy?: HostKeyPolicy | undefined;
  /**
   * Reuse one `ControlMaster` session across commands. Off by default: a
   * master keeps the groups it logged in with, so `usermod -aG` never takes
   * effect for later commands.
   * @default false
   */
  multiplex?: boolean | undefined;
  /** @default "10 seconds" */
  connectTimeout?: Duration.Input | undefined;
  /**
   * Values to keep out of errors and logs. `Redacted` env values passed to
   * `exec` are added automatically.
   */
  secrets?: ReadonlyArray<Redacted.Redacted> | undefined;
  /**
   * Not in alchemy-run/alchemy#1862 (see UPSTREAM.md): the login user's
   * password, for hosts whose sudo always asks (Synology DSM). `sudo` steps
   * then run `sudo -k -S`, with the password as the first line of stdin, ahead
   * of the env payload and the command's own input; sudo reads exactly that
   * line. `-k` makes sudo always ask, so a cached timestamp can never let the
   * password fall through to the command. Without it, `sudo -n`.
   */
  sudoPassword?: Redacted.Redacted | undefined;
  /**
   * Not in #1862 (see UPSTREAM.md): log in with this password, for hosts
   * with no key of ours (an OpenWrt router's root). Fed to ssh by an askpass
   * script in the session's private temp directory, which reads it from the
   * child's environment: never in argv, never on a TTY. Turns `BatchMode`
   * off for this session only.
   */
  password?: Redacted.Redacted | undefined;
}

export interface ExecOptions {
  /** Run as root via `sudo -n -H` (or `sudo -k -S -H` with `sudoPassword`). */
  sudo?: boolean | undefined;
  cwd?: string | undefined;
  /** Exported inside the remote script, so they survive `sudo`. */
  env?: Record<string, string | Redacted.Redacted> | undefined;
  stdin?: string | Uint8Array | undefined;
  timeout?: Duration.Input | undefined;
  /** The remote shell that runs the command. @default "sh" */
  shell?: string | undefined;
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Session {
  readonly host: string;
  readonly user: string;
  /**
   * Run a command. A non-zero exit is returned in `code`, not failed: only a
   * lost session, a refused `sudo` or a timeout fail.
   */
  readonly exec: (
    command: string,
    options?: ExecOptions,
  ) => Effect.Effect<ExecResult, ExecError>;
  /** Copy a local file, or bytes, to `remote`, creating its parent directory. */
  readonly upload: (
    local: string | Uint8Array,
    remote: string,
  ) => Effect.Effect<void, TransferError | ExecError>;
  /** Succeeds once the remote shell answers. */
  readonly ping: Effect.Effect<void, SessionError>;
  /** Strip the session's secrets from a string before it is logged or stored. */
  readonly redact: (value: string) => string;
}

export class Client extends Context.Service<Client, Session>()(
  'shoemaker-alchemy/ssh/src/client',
) {}

const RC_MARKER = '__alchemy_ssh_rc=';
const SUDO_MARKER = '__alchemy_ssh_sudo';

// macOS caps a Unix socket path at 104 bytes; `%C` expands to 40 and OpenSSH
// may add a 17-byte suffix.
const CONTROL_PATH_LIMIT = 104 - 40 - 17;

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * `export` lines for `env`. They are sent ahead of the command's stdin rather
 * than on the command line, where they would show up in `ps` and sudo's log.
 */
export const envPayload = (env: ExecOptions['env'] = {}) =>
  new TextEncoder().encode(
    Arr.join(
      Arr.map(
        Rec.toEntries(env),
        ([name, value]) => `export ${name}=${quote(value)}\n`,
      ),
      '',
    ),
  );

/**
 * The remote side of one `exec`: env (read from stdin), `cd` and the command
 * under one shell (and one `sudo`), then the exit-code sentinel. Under `sudo`
 * a marker is printed first, so a refused `sudo` is told apart from the
 * command failing.
 */
export const remoteScript = (
  command: string,
  options: Pick<ExecOptions, 'sudo' | 'cwd' | 'env' | 'shell'> = {},
  sudoWithPassword = false,
) => {
  const env = envPayload(options.env).length;

  const lines = [
    ...(options.sudo === true ? [`printf '%s\\n' ${SUDO_MARKER}`] : []),
    ...(env === 0 ? [] : [`eval "$(dd bs=1 count=${env} 2>/dev/null)"`]),
    ...(options.cwd === undefined ? [] : [`cd ${quote(options.cwd)} || exit`]),
    command,
  ];

  const script = `${options.shell ?? 'sh'} -c ${quote(Arr.join(lines, '\n'))}`;
  const sudo = sudoWithPassword ? "sudo -k -S -p '' -H" : 'sudo -n -H';

  return `${options.sudo === true ? `${sudo} ${script}` : script}; printf '\\n${RC_MARKER}%d\\n' "$?"`;
};

/** Split the sentinel off stdout; `undefined` when the shell never reported. */
const parseSentinel = (stdout: string) => {
  const found = Str.lastIndexOf(stdout, `\n${RC_MARKER}`);

  if (Option.isNone(found)) return undefined;
  const at = found.value;

  const code = Number.parseInt(
    Str.slice(stdout, at + 1 + RC_MARKER.length),
    10,
  );

  return Number.isNaN(code)
    ? undefined
    : { code, stdout: Str.slice(stdout, 0, at) };
};

/** Why a session never reached the remote shell, from what `ssh` printed. */
const sessionFailure = (input: {
  host: string;
  user: string;
  code: number;
  stderr: string;
}): SessionError => {
  const detail = `ssh exited ${input.code}: ${Str.trim(input.stderr) || 'no output'}`;

  if (
    Str.includes(input.stderr, 'Host key verification failed') ||
    Str.includes(input.stderr, 'REMOTE HOST IDENTIFICATION HAS CHANGED')
  ) {
    return HostKeyMismatch.make({ message: detail, ...input });
  }

  if (Str.includes(input.stderr, 'Permission denied (')) {
    return AuthenticationFailed.make({ message: detail, ...input });
  }

  return ConnectionLost.make({ message: detail, ...input });
};

const HOST_KEY_ARGS: Record<HostKeyPolicy, string[]> = {
  strict: ['-o', 'StrictHostKeyChecking=yes'],
  'accept-new': ['-o', 'StrictHostKeyChecking=accept-new'],
  off: ['-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null'],
};

/**
 * Open a session against one host over the system `ssh`/`scp` binaries. The
 * key is written 0600 into a temp directory that lives as long as the scope.
 */
export const connect = Effect.fn('Ssh.connect')(function* (
  options: ConnectOptions,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const { host, user } = options;
  const dest = `${user}@${host}`;
  // scp needs an IPv6 address in brackets.
  const scpDest = Str.includes(host, ':') ? `${user}@[${host}]` : dest;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'alchemy-ssh-' });

  // Alchemy's own redaction, as `Command.Exec` uses it: every form of every
  // secret, including ones nested in a redacted object.
  const secrets = new Set(
    collectRedactedSecrets([
      options.secrets,
      options.sudoPassword,
      options.password,
    ]),
  );

  let marker = redactionMarker([...secrets], '[REDACTED]');

  const learn = (values: ExecOptions['env']) => {
    const known = secrets.size;

    for (const secret of collectRedactedSecrets(values)) secrets.add(secret);

    if (secrets.size !== known)
      marker = redactionMarker([...secrets], '[REDACTED]');
  };

  const redact = (value: string) => redactText(value, [...secrets], marker);

  const keyArgs: string[] = [];

  if (options.privateKey !== undefined) {
    const keyPath = path.join(dir, 'id');

    const privateKey = yield* options.privateKey.pipe(
      Redacted.value,
      openSshPrivateKey,
    );

    yield* fs.writeFileString(keyPath, `${Str.trimEnd(privateKey)}\n`);
    yield* fs.chmod(keyPath, 0o600);
    keyArgs.push('-i', keyPath);

    if (options.identitiesOnly !== false) {
      keyArgs.push('-o', 'IdentitiesOnly=yes');
    }
  }

  // Password login: ssh runs this instead of prompting (SSH_ASKPASS_REQUIRE).
  const askpassEnv: Record<string, string | Redacted.Redacted> = {};

  if (options.password !== undefined) {
    const askpass = path.join(dir, 'askpass');
    yield* fs.writeFileString(
      askpass,
      `#!/bin/sh\nprintf '%s\\n' "$ALCHEMY_SSH_PASSWORD"\n`,
    );
    yield* fs.chmod(askpass, 0o700);
    askpassEnv.SSH_ASKPASS = askpass;
    askpassEnv.SSH_ASKPASS_REQUIRE = 'force';
    askpassEnv.ALCHEMY_SSH_PASSWORD = options.password;
  }

  const controlPath =
    `${dir}/cm-%C`.length - 2 <= CONTROL_PATH_LIMIT
      ? `${dir}/cm-%C`
      : '/tmp/alchemy-ssh-%C';

  const commonArgs = [
    ...(options.password === undefined
      ? ['-o', 'BatchMode=yes']
      : ['-o', 'BatchMode=no', '-o', 'NumberOfPasswordPrompts=1']),
    '-o',
    `ConnectTimeout=${Duration.toSeconds(options.connectTimeout ?? '10 seconds')}`,
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'LogLevel=ERROR',
    ...HOST_KEY_ARGS[options.hostKeyPolicy ?? 'accept-new'],
    ...keyArgs,
    ...(options.multiplex === true
      ? [
          '-o',
          'ControlMaster=auto',
          '-o',
          `ControlPath=${controlPath}`,
          '-o',
          'ControlPersist=60s',
        ]
      : []),
  ];

  const port = String(options.port ?? 22);
  const sshArgs = [...commonArgs, '-p', port];
  const scpArgs = [...commonArgs, '-P', port];

  const run = (
    bin: 'ssh' | 'scp',
    args: string[],
    stdin: ReadonlyArray<Uint8Array> = [],
  ) =>
    spawner
      .spawn(
        ChildProcess.make(bin, args, {
          stdin: stdin.length === 0 ? 'ignore' : Stream.fromIterable(stdin),
          stdout: 'pipe',
          stderr: 'pipe',
          // Without a password there is no env, and the child inherits ours
          // as is.
          env: options.password === undefined ? undefined : askpassEnv,
          extendEnv: true,
          detached: false,
        }),
      )
      .pipe(
        Effect.flatMap((child) =>
          Effect.all(
            {
              code: Effect.map(child.exitCode, Number),
              stdout: child.stdout.pipe(Stream.decodeText, Stream.mkString),
              stderr: child.stderr.pipe(Stream.decodeText, Stream.mkString),
            },
            { concurrency: 'unbounded' },
          ),
        ),
        Effect.scoped,
        Effect.mapError((error) =>
          SpawnError.make({
            message: `${bin} could not be started: ${error.message}`,
            host,
            bin,
          }),
        ),
      );

  const exec: Session['exec'] = Effect.fn('Ssh.exec')(function* (
    command: string,
    execOptions: ExecOptions = {},
  ) {
    yield* Effect.annotateCurrentSpan({ host, command: redact(command) });

    const invalid = Arr.filter(
      Rec.keys(execOptions.env ?? {}),
      (name) => !ENV_NAME.test(name),
    );

    if (invalid.length > 0) {
      return yield* InvalidEnvName.make({
        message: `invalid environment variable name: ${Arr.join(invalid, ', ')}`,
        names: invalid,
      });
    }

    learn(execOptions.env);
    const env = envPayload(execOptions.env);

    const input = Predicate.isString(execOptions.stdin)
      ? new TextEncoder().encode(execOptions.stdin)
      : execOptions.stdin;

    const password =
      execOptions.sudo === true && options.sudoPassword !== undefined
        ? new TextEncoder().encode(`${Redacted.value(options.sudoPassword)}\n`)
        : undefined;

    // sudo reads the password's line first, then the script reads the env
    // payload by length, then the command gets the rest.
    const stdin = Arr.filter(
      [password, env, input],
      (chunk): chunk is Uint8Array => chunk !== undefined && chunk.length > 0,
    );

    const spawned = run(
      'ssh',
      [
        ...sshArgs,
        dest,
        '--',
        remoteScript(command, execOptions, password !== undefined),
      ],
      stdin,
    );

    const timeout = execOptions.timeout;

    const raw = yield* timeout === undefined
      ? spawned
      : spawned.pipe(
          Effect.timeoutOrElse({
            duration: timeout,
            orElse: () =>
              Effect.fail(
                ExecTimeout.make({
                  message: `remote command did not finish within ${Duration.format(Duration.fromInputUnsafe(timeout))}`,
                  host,
                  command: redact(command),
                  timeout: Duration.format(Duration.fromInputUnsafe(timeout)),
                }),
              ),
          }),
        );

    const reported = parseSentinel(raw.stdout);

    if (reported === undefined) {
      return yield* sessionFailure({
        host,
        user,
        code: raw.code,
        stderr: redact(raw.stderr),
      });
    }

    if (execOptions.sudo !== true) {
      return { ...reported, stderr: raw.stderr };
    }

    if (!Str.startsWith(reported.stdout, `${SUDO_MARKER}\n`)) {
      return yield* SudoRefused.make({
        message: `sudo -n refused to run as root: ${redact(Str.trim(raw.stderr)) || 'no output'}`,
        host,
        user,
        stderr: redact(raw.stderr),
      });
    }

    return {
      code: reported.code,
      stdout: Str.slice(reported.stdout, SUDO_MARKER.length + 1),
      stderr: raw.stderr,
    };
  });

  const transferFailed = (input: {
    local: string;
    remote: string;
    code: number;
    stderr: string;
  }) =>
    TransferError.make({
      message: redact(
        `scp exited ${input.code}: ${Str.trim(input.stderr) || 'no output'}`,
      ),
      host,
      ...input,
      stderr: redact(input.stderr),
    });

  const upload: Session['upload'] = Effect.fn('Ssh.upload')(function* (
    local: string | Uint8Array,
    remote: string,
  ) {
    yield* Effect.annotateCurrentSpan({ host, remote });

    const localPath = Predicate.isString(local)
      ? local
      : yield* fs
          .makeTempFileScoped({ directory: dir, prefix: 'upload-' })
          .pipe(
            Effect.tap((staged) => fs.writeFile(staged, local)),
            Effect.mapError((error) =>
              transferFailed({
                local: dir,
                remote,
                code: -1,
                stderr: error.message,
              }),
            ),
          );

    const parent = Str.slice(
      remote,
      0,
      Option.getOrElse(Str.lastIndexOf(remote, '/'), () => -1),
    );

    if (parent !== '') {
      const made = yield* exec(`mkdir -p ${quote(parent)}`);

      if (made.code !== 0) {
        return yield* transferFailed({
          local: localPath,
          remote,
          code: made.code,
          stderr: made.stderr,
        });
      }
    }

    const result = yield* run('scp', [
      ...scpArgs,
      localPath,
      `${scpDest}:${remote}`,
    ]);

    if (result.code !== 0) {
      return yield* transferFailed({ local: localPath, remote, ...result });
    }
  }, Effect.scoped);

  const ping: Session['ping'] = run('ssh', [
    ...sshArgs,
    dest,
    '--',
    'true',
  ]).pipe(
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.void
        : Effect.fail(
            sessionFailure({
              host,
              user,
              code: result.code,
              stderr: redact(result.stderr),
            }),
          ),
    ),
    Effect.withSpan('Ssh.ping', { attributes: { host } }),
  );

  // Close the multiplexed master, if any.
  const reset =
    options.multiplex === true
      ? run('ssh', [...sshArgs, '-O', 'exit', dest]).pipe(Effect.ignore)
      : Effect.void;

  yield* Effect.addFinalizer(() => reset);

  return {
    host,
    user,
    exec,
    upload,
    ping,
    redact,
  } satisfies Session;
});

export type ConnectServices =
  | ChildProcessSpawner.ChildProcessSpawner
  | FileSystem.FileSystem
  | Path.Path
  | Scope.Scope;

/**
 * Ping until the remote shell answers. A server that was just created answers
 * some time after its API reports it running. Authentication and host-key
 * failures are not retried.
 */
export const waitForSsh = Effect.fn('Ssh.waitForSsh')(function* (
  client: Pick<Session, 'host' | 'ping'>,
  options: {
    timeout: Duration.Input;
    /** @default "5 seconds" */
    interval?: Duration.Input | undefined;
  },
) {
  yield* Effect.annotateCurrentSpan({ host: client.host });

  return yield* client.ping.pipe(
    Effect.retry({
      while: Predicate.isTagged(
        'shoemaker-alchemy/ssh/src/errors/ConnectionLost',
      ),
      schedule: Schedule.spaced(options.interval ?? '5 seconds').pipe(
        Schedule.upTo({ duration: options.timeout }),
      ),
    }),
  );
});
