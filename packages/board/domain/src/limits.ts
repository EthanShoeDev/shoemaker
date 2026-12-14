import * as Domain from '@alchemy.run/domain';
import * as Arr from 'effect/Array';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';

/**
 * How much a caller can add to one thread. Each is finite, so nothing a
 * stranger, a loop or a schedule does can grow a thread without end, and a
 * refused command stores nothing. Only new commands are checked: events
 * already stored still load.
 */
export const LIMITS = {
  /** Characters in a thread's id, its channel's name, or a dependency's id. */
  id: 200,
  /** Characters in a thread's title. */
  title: 200,
  /** Characters in a message, a note or a follow-up. */
  text: 8000,
  /** Labels on one thread. */
  labels: 32,
  /** Characters in one label. */
  label: 200,
  /** Tasks one task depends on. */
  dependencies: 32,
  /**
   * Entries a caller can add to one thread: messages, follow-ups, labels,
   * claims, renewals and releases alike. Completing or releasing a task you
   * hold is never refused for it, so work can still end.
   */
  entries: 2000,
  /** Follow-ups scheduled and not yet posted in one thread. */
  followUps: 20,
} as const;

export type Limit = keyof typeof LIMITS;

/** A command would take a thread past one of the board's limits. */
export class LimitReached extends Domain.Rejection(
  'LimitReached',
  {
    limit: Schema.Literals([
      'id',
      'title',
      'text',
      'labels',
      'label',
      'dependencies',
      'entries',
      'followUps',
    ]),
    max: Schema.Int,
  },
  {
    httpApiStatus: 422,
    description:
      "The command would take the thread past one of the board's limits, named in `limit`. Nothing was stored.",
  },
) {}

/** The first limit that holds `true` in `broken`, as a rejection. */
export const firstBroken = (broken: Partial<Record<Limit, boolean>>) =>
  Option.match(
    Arr.findFirst(Record.keys(LIMITS), (limit) => broken[limit] === true),
    {
      onNone: () => undefined,
      onSome: (limit) => LimitReached.make({ limit, max: LIMITS[limit] }),
    },
  );

/** Whether `text` is longer than `limit` allows. */
export const tooLong = (
  limit: 'id' | 'title' | 'text' | 'label',
  text: string | null | undefined,
) => Predicate.isNotNullish(text) && text.length > LIMITS[limit];

/** Whether `labels` break the label limits. */
export const labelsBroken = (labels: ReadonlyArray<string>) => ({
  labels: labels.length > LIMITS.labels,
  label: Arr.some(labels, (label) => tooLong('label', label)),
});
