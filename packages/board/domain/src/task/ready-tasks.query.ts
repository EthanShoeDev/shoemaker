import * as Domain from '@alchemy.run/domain';
import {
  Array,
  Clock,
  Effect,
  Option,
  Predicate,
  Record,
  Schema,
} from 'effect';

import { ActorName } from '../actor.ts';
import { ChannelBoard } from '../channel/channel-board.view.ts';
import { ChannelId } from '../channel/channel.id.ts';
import { hasAll, Labels } from '../labels.ts';
import { Session } from '../session.middleware.ts';
import { ThreadId } from '../thread/thread.id.ts';

/** A task anyone may claim now. */
export const ReadyTask = Schema.Struct({
  threadId: ThreadId,
  title: Schema.String,
  author: Schema.NullOr(ActorName),
  labels: Labels,
});

/**
 * The tasks in a channel that may be claimed now: ready ones, and claimed
 * ones whose lease ran out. Filter by labels (`kind=bug`) to pick the work
 * an agent is for, then claim one with `ClaimTask`.
 */
export class ReadyTasks extends Domain.Query(
  'ReadyTasks',
  {
    input: {
      channel: ChannelId,
      labels: Schema.optional(
        Schema.Array(Schema.String).annotate({
          description:
            'Only tasks with every one of these labels, such as ["kind=bug"]',
        }),
      ),
    },
    success: Schema.Array(ReadyTask),
    waitsFor: [ChannelBoard],
    // The handler's own read of the board can time out as the wait before it
    // can.
    rejects: [Domain.ConsistencyTimeout],
    middleware: [Session],
  },
  {
    description:
      'List the tasks in a channel you can claim now, optionally only those with some labels. Claim one with ClaimTask; another agent may win it first.',
  },
) {}

export const ReadyTasksLive = ReadyTasks.toLayer(
  Effect.gen(function* () {
    const boards = yield* ChannelBoard;

    return Effect.fn(function* ({ channel, labels }) {
      const board = yield* boards.get(channel);
      const now = yield* Clock.currentTimeMillis;

      const threads = Option.match(board, {
        onNone: () => ({}),
        onSome: (b) => b.threads,
      });

      return Array.flatMap(Record.toEntries(threads), ([threadId, card]) => {
        const task = card.task;

        const claimable =
          Predicate.isTagged(task, 'Ready') ||
          (Predicate.isTagged(task, 'Claimed') && task.leaseUntil <= now);

        return claimable && hasAll(card.labels, labels ?? [])
          ? [
              {
                threadId: ThreadId.make(threadId),
                title: card.title,
                author: card.author,
                labels: card.labels,
              },
            ]
          : [];
      });
    });
  }),
);
