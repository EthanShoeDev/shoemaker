import * as Arr from 'effect/Array';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Formatter from 'effect/Formatter';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Result from 'effect/Result';
import * as Str from 'effect/String';

import { appliesTo, type Definition } from './secret.ts';

/** What `check` found for one definition at one stage. */
export type Status = 'present' | 'unset' | 'missing' | 'empty' | 'invalid';

export interface Finding {
  readonly definition: Definition;
  readonly status: Status;
  /** For `invalid`: the rule the value breaks, with the value itself redacted. */
  readonly reason?: string;
}

export const REDACTED = '<redacted>';

/** A failure status: `unset` is an optional value that's absent, which is fine. */
export const isFailure = (finding: Finding) =>
  finding.status === 'missing' ||
  finding.status === 'empty' ||
  finding.status === 'invalid';

/**
 * The first line of a parse error (the expectation, such as "Expected a valid
 * URL string"), with every occurrence of the value replaced. Effect's own
 * messages don't repeat the input, but a custom schema's might.
 */
export const describeIssue = (error: unknown, raw: string) => {
  const message =
    Predicate.hasProperty(error, 'cause') &&
    Predicate.hasProperty(error.cause, 'message') &&
    Predicate.isString(error.cause.message)
      ? error.cause.message
      : String(error);
  const [first] = Str.split(message, '\n');
  // Effect quotes a value in a message as Formatter.format does, escaped, so
  // that form is redacted too.
  const variants = Arr.filter(
    [raw, Str.slice(Formatter.format(raw), 1, -1)],
    Str.isNonEmpty,
  );
  return Arr.reduce(variants, Str.trim(first), (text, variant) =>
    Str.replaceAll(text, variant, REDACTED),
  );
};

/** One report line. Never holds a value: an invalid value's reason is redacted. */
export const formatFinding = (finding: Finding) => {
  const { name, description, filledBy } = finding.definition;
  const reason = finding.reason === undefined ? '' : ` (${finding.reason})`;
  const filler =
    filledBy === 'stack' && isFailure(finding)
      ? ' [the stack writes it: deploy that stack]'
      : '';
  const padding = Str.repeat(' ', Math.max(1, 9 - finding.status.length));
  return `  ${finding.status}${padding}${name} - ${description}${reason}${filler}`;
};

/** Check one definition against a raw value, as code reading it would see it. */
export const checkOne = Effect.fn('secrets.checkOne')(function* (
  definition: Definition,
  raw: string | undefined,
) {
  const exit = yield* Effect.exit(definition.parse(raw));
  if (Exit.isSuccess(exit)) {
    const status: Status =
      definition.optional && raw === undefined ? 'unset' : 'present';
    return { definition, status } satisfies Finding;
  }
  if (raw === undefined)
    return { definition, status: 'missing' } satisfies Finding;
  if (raw === '') return { definition, status: 'empty' } satisfies Finding;
  return {
    definition,
    status: 'invalid',
    reason: describeIssue(exit.cause.pipe(Cause.findError, Result.merge), raw),
  } satisfies Finding;
});

/** Check every definition that applies to the stage against an environment. */
export const checkAll = Effect.fn('secrets.checkAll')(function* (
  definitions: ReadonlyArray<Definition>,
  env: Readonly<Record<string, string | undefined>>,
  stage: string,
) {
  const applicable = Arr.filter(definitions, (definition) =>
    appliesTo(definition, stage),
  );
  return yield* Effect.forEach(
    applicable,
    (definition) =>
      checkOne(
        definition,
        Option.getOrUndefined(Rec.get(env, definition.name)),
      ),
    { concurrency: 1 },
  );
});
