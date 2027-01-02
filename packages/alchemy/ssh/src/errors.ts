import { UserFacingError } from 'alchemy/UserFacingError';
import * as Schema from 'effect/Schema';

/** The `ssh`/`scp` binary could not be started. */
export class SpawnError extends Schema.TaggedError<
  SpawnError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/SpawnError', {
  message: Schema.String,
  host: Schema.String,
  bin: Schema.String,
}) {}

/**
 * The session dropped before the remote command reported its exit code. The
 * only transport failure worth retrying.
 */
export class ConnectionLost extends Schema.TaggedError<
  ConnectionLost,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/ConnectionLost', {
  message: Schema.String,
  host: Schema.String,
  stderr: Schema.String,
}) {}

/** The server refused every offered key. Not retried. */
export class AuthenticationFailed extends Schema.TaggedError<
  AuthenticationFailed,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/AuthenticationFailed', {
  message: Schema.String,
  host: Schema.String,
  user: Schema.String,
  stderr: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** The host key does not match `known_hosts`. Not retried. */
export class HostKeyMismatch extends Schema.TaggedError<
  HostKeyMismatch,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/HostKeyMismatch', {
  message: Schema.String,
  host: Schema.String,
  stderr: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** `sudo -n` refused to run the command, e.g. it needs a password. */
export class SudoRefused extends Schema.TaggedError<
  SudoRefused,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/SudoRefused', {
  message: Schema.String,
  host: Schema.String,
  user: Schema.String,
  stderr: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** An `env` key is not a valid shell variable name. */
export class InvalidEnvName extends Schema.TaggedError<
  InvalidEnvName,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/InvalidEnvName', {
  message: Schema.String,
  names: Schema.Array(Schema.String),
}) {
  readonly [UserFacingError] = true;
}

/** The remote command outlived its `timeout`. */
export class ExecTimeout extends Schema.TaggedError<
  ExecTimeout,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/ExecTimeout', {
  message: Schema.String,
  host: Schema.String,
  command: Schema.String,
  timeout: Schema.String,
}) {}

/** `scp` exited non-zero. */
export class TransferError extends Schema.TaggedError<
  TransferError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/TransferError', {
  message: Schema.String,
  host: Schema.String,
  local: Schema.String,
  remote: Schema.String,
  code: Schema.Finite,
  stderr: Schema.String,
}) {}

/**
 * A command exited non-zero, from a caller that asked for its output:
 * `exec` returns the exit code instead.
 */
export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/errors/CommandFailed', {
  message: Schema.String,
  command: Schema.String,
  code: Schema.Finite,
  stderr: Schema.String,
}) {}

/** Failures that stop a session from reaching the remote shell. */
export type SessionError =
  | SpawnError
  | ConnectionLost
  | AuthenticationFailed
  | HostKeyMismatch;

export type ExecError =
  | SessionError
  | SudoRefused
  | ExecTimeout
  | InvalidEnvName;
