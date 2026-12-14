import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import type { ClientShape, ExecOptions, ExecResult } from './client.ts';
import { ConnectionLost } from './errors.ts';
import { run } from './internal/run.ts';
import type { Facts, Mode, Recipe, VarsSchema } from './recipe.ts';

/** One command a recipe sent to the scripted host. */
export interface Issued {
  command: string;
  options: ExecOptions;
}

/** The host's answer to one command, or the session dropping on it. */
export type Respond = (
  command: string,
  options: ExecOptions,
) => Partial<ExecResult> | ConnectionLost | undefined;

/** A command that exited 0 and printed `stdout`. */
export const ok = (stdout = ''): Partial<ExecResult> => ({ code: 0, stdout });

/** The session dropping, as `ssh` exiting 255 reports it. */
export const lost = () =>
  ConnectionLost.make({
    message: 'ssh exited 255',
    host: '203.0.113.5',
    stderr: '',
  });

/** Answers commands in the order they arrive. */
export const inOrder = (
  answers: ReadonlyArray<Partial<ExecResult> | ConnectionLost>,
): Respond => {
  let index = 0;
  return () => answers[index++];
};

/**
 * A host that answers every command from `respond` and records it, for
 * testing a recipe or a custom step without a machine. The only way to run a
 * recipe outside `Ssh.Provision`: against a real host, a recipe runs from the
 * stack, so it deploys, drift-checks and runs in CI with everything else.
 *
 * @example
 * const host = Ssh.Testing.host((command) =>
 *   command.startsWith("dpkg-query") ? Ssh.Testing.ok("nginx\tinstall ok installed\t1.24\n") : undefined,
 * );
 * const summary = yield* host.run(Web, { vars: { domain: "example.com" }, mode: "check" });
 * expect(summary.pending).toEqual([]);
 */
export const host = (
  respond: Respond = () => undefined,
  options: {
    /** What the facts probe reports. Ubuntu 24.04 on x86_64 by default. */
    facts?: Partial<Facts> | undefined;
    /** Stands in for the session's redaction of its secrets. */
    redact?: ((value: string) => string) | undefined;
  } = {},
) => {
  const issued: Issued[] = [];
  const facts: Facts = {
    distroId: 'ubuntu',
    distroVersion: '24.04',
    arch: 'x86_64',
    initSystem: 'systemd',
    pkgManager: 'apt',
    ...options.facts,
  };
  const client: ClientShape = {
    host: '203.0.113.5',
    user: 'test',
    exec: (command, execOptions = {}) =>
      Effect.suspend(() => {
        issued.push({ command, options: execOptions });
        if (Str.startsWith(command, '. /etc/os-release')) {
          return Effect.succeed({
            code: 0,
            stdout: Arr.join(
              [
                facts.distroId,
                facts.distroVersion,
                facts.arch,
                facts.initSystem ?? '-',
                facts.pkgManager ?? '-',
              ],
              '\n',
            ),
            stderr: '',
          });
        }
        const answer = respond(command, execOptions) ?? {};
        return Schema.is(ConnectionLost)(answer)
          ? Effect.fail(answer)
          : Effect.succeed({
              code: answer.code ?? 0,
              stdout: answer.stdout ?? '',
              stderr: answer.stderr ?? '',
            });
      }),
    upload: () => Effect.void,
    ping: Effect.void,
    redact: options.redact ?? ((value) => value),
  };
  return {
    /** Every command so far, in order, the facts probe included. */
    issued,
    /** Run `recipe` against this host, as `Ssh.Provision` would. */
    run: <S extends VarsSchema>(
      recipe: Recipe<S>,
      runOptions: { vars: S['Encoded']; mode?: Mode | undefined },
    ) =>
      run(recipe, {
        client,
        mode: runOptions.mode ?? 'apply',
        vars: runOptions.vars,
      }),
  };
};
