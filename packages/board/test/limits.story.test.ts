import { Story } from '@alchemy.run/domain/Story';
import { describe, it } from '@effect/vitest';
import * as Arr from 'effect/Array';
import * as Str from 'effect/String';

import { ActorName } from '../domain/src/actor.ts';
import { Board, BoardHandlers } from '../domain/src/board.model.ts';
import { ChannelId } from '../domain/src/channel/channel.id.ts';
import { CurrentActor } from '../domain/src/current-actor.context.ts';
import { LIMITS, LimitReached, type Limit } from '../domain/src/limits.ts';
import {
  ClaimTask,
  TaskClaimed,
} from '../domain/src/task/claim-task.command.ts';
import {
  CompleteTask,
  TaskCompleted,
} from '../domain/src/task/complete-task.command.ts';
import {
  CreateTask,
  TaskCreated,
} from '../domain/src/task/create-task.command.ts';
import {
  ReleaseTask,
  TaskReleased,
} from '../domain/src/task/release-task.command.ts';
import {
  LeaseRenewed,
  RenewLease,
} from '../domain/src/task/renew-lease.command.ts';
import {
  LabelThread,
  ThreadLabeled,
} from '../domain/src/thread/label-thread.command.ts';
import {
  MessagePosted,
  PostMessage,
} from '../domain/src/thread/post-message.command.ts';
import {
  FollowUpScheduled,
  ScheduleFollowUp,
} from '../domain/src/thread/schedule-follow-up.command.ts';
import {
  StartThread,
  ThreadStarted,
} from '../domain/src/thread/start-thread.command.ts';
import { ThreadSummary } from '../domain/src/thread/thread-summary.view.ts';
import { Thread } from '../domain/src/thread/thread.aggregate.ts';
import { ThreadId } from '../domain/src/thread/thread.id.ts';

const story = Story.make(Board, { layer: BoardHandlers });

/** Every story's clock starts here. */
const T0 = Date.parse('2026-01-01T00:00:00.000Z');
const HOUR = 60 * 60_000;

const sam = ActorName.make('sam');
const fixer = ActorName.make('fixer');
const as = (actor: ActorName) => Story.provide(CurrentActor, actor);

const dev = ChannelId.make('dev');
const t1 = Thread.ref('t-1');

const refused = (limit: Limit) =>
  Story.rejected(LimitReached.make({ limit, max: LIMITS[limit] }));

/** `n` characters: one more than a limit of `n - 1`. */
const chars = (n: number) => Str.repeat(n)('x');

/** `n` copies of what `make(i)` makes. */
const times = <A>(n: number, make: (i: number) => A) => Arr.makeBy(n, make);

const task = {
  channel: dev,
  title: 'Checkout 500s',
  text: 'POST /checkout fails for EU carts',
  labels: [],
};
const taskCreated = TaskCreated.make({ ...task, author: sam, waitingOn: [] });
/** What a conversation started by sam holds. */
const started = { ...task, author: sam };
const conversation = ThreadStarted.make(started);
const claimed = TaskClaimed.make({
  by: fixer,
  claim: 'c-1',
  leaseUntil: T0 + HOUR,
});
const renewed = LeaseRenewed.make({
  by: fixer,
  claim: 'c-1',
  leaseUntil: T0 + HOUR,
});

/** A refused start stores nothing. */
const nothingStored = [Story.then(t1)] as const;

describe('Every limit refuses what would pass it, and stores nothing', () => {
  it.effect('a title, a text, or an id too long', () =>
    story(
      as(sam),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          ...task,
          title: chars(LIMITS.title + 1),
        }),
      ),
      refused('title'),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          ...task,
          text: chars(LIMITS.text + 1),
        }),
      ),
      refused('text'),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          ...task,
          channel: ChannelId.make(chars(LIMITS.id + 1)),
        }),
      ),
      refused('id'),
      Story.when(
        StartThread.make({
          threadId: ThreadId.make(chars(LIMITS.id + 1)),
          ...task,
        }),
      ),
      refused('id'),
      ...nothingStored,
    ),
  );

  it.effect('a message, or a note, too long', () =>
    story(
      Story.given(t1, taskCreated, claimed),
      as(fixer),
      Story.when(
        PostMessage.make({ threadId: t1.id, text: chars(LIMITS.text + 1) }),
      ),
      refused('text'),
      Story.when(
        CompleteTask.make({ threadId: t1.id, note: chars(LIMITS.text + 1) }),
      ),
      refused('text'),
      Story.when(
        ScheduleFollowUp.make({
          threadId: t1.id,
          text: chars(LIMITS.text + 1),
          inSeconds: 60,
        }),
      ),
      refused('text'),
      Story.then(t1),
    ),
  );

  it.effect('too many labels, or one too long', () =>
    story(
      as(sam),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          ...task,
          labels: times(LIMITS.labels + 1, (i) => `n=${i}`),
        }),
      ),
      refused('labels'),
      ...nothingStored,
      Story.given(t1, conversation),
      Story.when(
        LabelThread.make({
          threadId: t1.id,
          add: times(LIMITS.labels + 1, (i) => `n=${i}`),
        }),
      ),
      refused('labels'),
      Story.when(
        LabelThread.make({ threadId: t1.id, add: [chars(LIMITS.label + 1)] }),
      ),
      refused('label'),
      Story.then(t1),
    ),
  );

  it.effect('a thread from before the limits can still shed labels', () => {
    const many = times(LIMITS.labels + 8, (i) => `n=${i}`);
    return story(
      Story.given(t1, ThreadStarted.make({ ...started, labels: many })),
      as(sam),
      Story.when(LabelThread.make({ threadId: t1.id, remove: ['n=0'] })),
      Story.then(
        t1,
        ThreadLabeled.make({ labels: Arr.drop(many, 1), by: sam }),
      ),
    );
  });

  it.effect('a task that depends on too many tasks', () =>
    story(
      as(sam),
      Story.when(
        CreateTask.make({
          threadId: t1.id,
          ...task,
          dependsOn: times(LIMITS.dependencies + 1, (i) =>
            ThreadId.make(`t-${i + 2}`),
          ),
        }),
      ),
      refused('dependencies'),
      Story.when(
        CreateTask.make({
          threadId: t1.id,
          ...task,
          dependsOn: [ThreadId.make(chars(LIMITS.id + 1))],
        }),
      ),
      refused('id'),
      ...nothingStored,
    ),
  );

  it.effect('an agent scheduling follow-ups in a loop', () =>
    story(
      Story.given(
        t1,
        conversation,
        ...times(LIMITS.followUps, (i) =>
          FollowUpScheduled.make({
            followUpId: `f-${i}`,
            text: 'check again',
            at: T0 + HOUR,
            by: fixer,
          }),
        ),
      ),
      as(fixer),
      Story.when(
        ScheduleFollowUp.make({
          threadId: t1.id,
          text: 'check again',
          inSeconds: 60,
        }),
      ),
      refused('followUps'),
      Story.then(t1),
    ),
  );
});

describe('A full thread refuses entries, but its task can still end', () => {
  // Started, claimed, and renewed until the thread holds the most it can.
  const full = Story.given(
    t1,
    taskCreated,
    claimed,
    ...times(LIMITS.entries - 2, () => renewed),
  );

  it.effect('an agent renewing in a loop can still complete', () =>
    story(
      full,
      as(fixer),
      Story.when(RenewLease.make({ threadId: t1.id })),
      refused('entries'),
      Story.when(PostMessage.make({ threadId: t1.id, text: 'still here' })),
      refused('entries'),
      Story.when(CompleteTask.make({ threadId: t1.id, note: 'done' })),
      Story.then(
        t1,
        TaskCompleted.make({ by: fixer, note: 'done', dependents: [] }),
      ),
    ),
  );

  it.effect('and can still release, after which no one can claim', () =>
    story(
      full,
      as(fixer),
      Story.when(ReleaseTask.make({ threadId: t1.id })),
      Story.then(t1, TaskReleased.make({ by: fixer, note: null })),
      as(sam),
      Story.when(ClaimTask.make({ threadId: t1.id })),
      refused('entries'),
      Story.then(t1),
    ),
  );
});

describe('A board from before the limits', () => {
  it.effect('loads and reads threads past every limit', () => {
    const labels = times(
      LIMITS.labels + 8,
      (i) => `${chars(LIMITS.label)}${i}`,
    );
    const replies = LIMITS.entries + 100;
    return story(
      Story.given(
        t1,
        ThreadStarted.make({
          ...started,
          title: chars(LIMITS.title * 2),
          text: chars(LIMITS.text * 2),
          labels,
        }),
        ...times(replies, () =>
          MessagePosted.make({ text: chars(LIMITS.text + 1), author: fixer }),
        ),
      ),
      Story.view(ThreadSummary, t1, {
        channel: dev,
        title: chars(LIMITS.title * 2),
        labels,
        replies,
      }),
    );
  });
});
