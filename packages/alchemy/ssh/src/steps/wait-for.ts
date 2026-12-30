import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import type { ExecOptions, ExecResult } from '../client.ts';
import {
  applied,
  converged,
  diverged,
  execute,
  StepFailed,
  type Step,
  type StepPolicy,
} from '../recipe.ts';
import { clientExec } from './internal.ts';

export interface WaitForInput extends Pick<
  ExecOptions,
  'sudo' | 'cwd' | 'env' | 'shell'
> {
  name: string;
  /** The probe. It runs repeatedly, so it must be safe to repeat. */
  command: string;
  /** Whether the probe result satisfies the wait. @default exit code 0 */
  until?: ((result: ExecResult) => boolean) | undefined;
  /** Fail at once, without waiting for the deadline, when this holds. */
  abortWhen?: ((result: ExecResult) => boolean) | undefined;
  timeout: Duration.Input;
  /** @default "10 seconds" */
  interval?: Duration.Input | undefined;
  /** Added to the failure message when the deadline passes. */
  onTimeout?: string | undefined;
  policy?: StepPolicy | undefined;
}

class NotYet extends Schema.TaggedError<
  NotYet,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/steps/wait-for/NotYet', {
  result: Schema.Struct({
    code: Schema.Finite,
    stdout: Schema.String,
    stderr: Schema.String,
  }),
}) {}

export const makeWaitForStep = (input: WaitForInput): Step<ExecResult> => {
  const step = { kind: 'waitFor', name: input.name };
  const satisfied = input.until ?? ((result: ExecResult) => result.code === 0);
  const interval = input.interval ?? '10 seconds';

  const notMet = `condition not met within ${Duration.format(Duration.fromInputUnsafe(input.timeout))}${input.onTimeout === undefined ? '' : `: ${input.onTimeout}`}`;

  const failed = (message: string, result?: ExecResult) =>
    StepFailed.make({
      message: `waitFor[${input.name}]: ${message}`,
      kind: step.kind,
      step: step.name,
      command: input.command,
      ...result,
    });

  // Each probe is bounded by the interval, so a hung probe cannot outlive
  // the deadline.
  const probe = Effect.flatMap(clientExec, (run) =>
    run(input.command, {
      sudo: input.sudo,
      cwd: input.cwd,
      env: input.env,
      shell: input.shell,
      timeout: interval,
    }),
  );

  return {
    ...step,
    policy: input.policy,
    verify: false,
    check: Effect.map(probe, (result) =>
      satisfied(result)
        ? converged(result)
        : diverged({ ready: false, code: result.code }, { ready: true }),
    ),
    apply: Effect.gen(function* () {
      const attempt = Effect.gen(function* () {
        const result = yield* probe;

        if (satisfied(result)) return result;

        if (input.abortWhen?.(result) === true) {
          return yield* failed('condition can no longer be met', result);
        }

        return yield* NotYet.make({ result });
      });

      const result = yield* attempt.pipe(
        Effect.retry({
          while: (error) =>
            Predicate.isTagged(
              error,
              'shoemaker-alchemy/ssh/src/steps/wait-for/NotYet',
            ) ||
            Predicate.isTagged(
              error,
              'shoemaker-alchemy/ssh/src/errors/ExecTimeout',
            ),
          schedule: Schedule.spaced(interval).pipe(
            Schedule.upTo({ duration: input.timeout }),
          ),
        }),
        Effect.catchTags({
          'shoemaker-alchemy/ssh/src/steps/wait-for/NotYet': (error) =>
            Effect.fail(failed(notMet, error.result)),
          // The last probe hung, so there is no result to show.
          'shoemaker-alchemy/ssh/src/errors/ExecTimeout': (error) =>
            Effect.fail(failed(`${notMet} (${error.message})`)),
        }),
      );

      return applied(result);
    }),
  };
};

/**
 * Poll a probe until it reports the condition holds, e.g. a health check
 * after a deploy. `check` probes once, so a dry run reports whether the
 * condition holds now.
 */
export const waitFor = (input: WaitForInput) => execute(makeWaitForStep(input));
