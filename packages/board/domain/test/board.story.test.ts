import { Story } from '@alchemy.run/domain/Story';
import { describe, expect, it } from '@effect/vitest';
import { Array } from 'effect';

import { ActorName } from '../src/actor.ts';
import { Board, BoardHandlers } from '../src/board.model.ts';
import { ChannelBoard } from '../src/channel/channel-board.view.ts';
import { ChannelId } from '../src/channel/channel.id.ts';
import { CurrentActor } from '../src/current-actor.context.ts';
import { DependentRegistered } from '../src/task/await-task.command.ts';
import {
  AlreadyClaimed,
  ClaimTask,
  NotReady,
  TaskClaimed,
} from '../src/task/claim-task.command.ts';
import {
  CompleteTask,
  TaskCompleted,
} from '../src/task/complete-task.command.ts';
import {
  CreateTask,
  DependsOnItself,
  TaskCreated,
} from '../src/task/create-task.command.ts';
import { LeaseExpired } from '../src/task/expire-lease.command.ts';
import { DependencyDone } from '../src/task/mark-dependency-done.command.ts';
import { NotATask } from '../src/task/not-a-task.rejection.ts';
import { NotYourClaim } from '../src/task/not-your-claim.rejection.ts';
import { ReadyTasks } from '../src/task/ready-tasks.query.ts';
import { ReleaseTask, TaskReleased } from '../src/task/release-task.command.ts';
import { LeaseRenewed, RenewLease } from '../src/task/renew-lease.command.ts';
import { AlreadyStarted } from '../src/thread/already-started.rejection.ts';
import { FollowUpDelivered } from '../src/thread/deliver-follow-up.command.ts';
import {
  LabelThread,
  ThreadLabeled,
} from '../src/thread/label-thread.command.ts';
import { NotStarted } from '../src/thread/not-started.rejection.ts';
import {
  MessagePosted,
  PostMessage,
} from '../src/thread/post-message.command.ts';
import {
  FollowUpScheduled,
  ScheduleFollowUp,
} from '../src/thread/schedule-follow-up.command.ts';
import {
  StartThread,
  ThreadStarted,
} from '../src/thread/start-thread.command.ts';
import { ThreadSummary } from '../src/thread/thread-summary.view.ts';
import {
  ThreadTimeline,
  TimelineEntry,
} from '../src/thread/thread-timeline.view.ts';
import { Thread } from '../src/thread/thread.aggregate.ts';

const story = Story.make(Board, { layer: BoardHandlers });

/** Every story's clock starts here. */
const T0 = Date.parse('2026-01-01T00:00:00.000Z');
const MINUTE = 60_000;

const sam = ActorName.make('sam');
const fixer = ActorName.make('fixer');
const reviewer = ActorName.make('reviewer');
const as = (actor: ActorName) => Story.provide(CurrentActor, actor);

/** The tasks ReadyTasks lists, by id. */
const ready =
  (...threads: ReadonlyArray<{ readonly id: string }>) =>
  (rows: ReadonlyArray<{ readonly threadId: string }>) =>
    expect(Array.map(rows, (row) => row.threadId)).toEqual(
      Array.map(threads, (thread) => thread.id),
    );

const dev = ChannelId.make('dev');
const t1 = Thread.ref('t-1');
const t2 = Thread.ref('t-2');
const t3 = Thread.ref('t-3');

const bug = {
  channel: dev,
  title: 'Checkout 500s',
  text: 'POST /checkout fails for EU carts',
  labels: ['kind=bug'],
};

const bugCreated = TaskCreated.make({ ...bug, author: sam, waitingOn: [] });

describe('Board', () => {
  it.effect('a conversation collects replies and labels', () =>
    story(
      as(sam),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          channel: dev,
          title: 'Deploys',
          text: 'Who owns prod?',
        }),
      ),
      Story.then(
        t1,
        ThreadStarted.make({
          channel: dev,
          title: 'Deploys',
          text: 'Who owns prod?',
          labels: [],
          author: sam,
        }),
      ),
      Story.when(
        StartThread.make({
          threadId: t1.id,
          channel: dev,
          title: 'Again',
          text: 'again',
        }),
      ),
      Story.rejected(AlreadyStarted.make({ channel: dev })),
      as(fixer),
      Story.when(PostMessage.make({ threadId: t1.id, text: 'I do' })),
      Story.then(t1, MessagePosted.make({ text: 'I do', author: fixer })),
      Story.when(
        LabelThread.make({
          threadId: t1.id,
          add: ['team=infra', 'kind=q', 'team=infra'],
        }),
      ),
      Story.then(
        t1,
        ThreadLabeled.make({ labels: ['team=infra', 'kind=q'], by: fixer }),
      ),
      Story.when(LabelThread.make({ threadId: t1.id, remove: ['kind=q'] })),
      Story.then(t1, ThreadLabeled.make({ labels: ['team=infra'], by: fixer })),
      Story.when(ClaimTask.make({ threadId: t1.id })),
      Story.rejected(NotATask.make()),
      Story.when(PostMessage.make({ threadId: t2.id, text: 'hello?' })),
      Story.rejected(NotStarted.make()),
      Story.view(ThreadSummary, t1, {
        channel: dev,
        replies: 1,
        labels: ['team=infra'],
      }),
      Story.emitted(ThreadTimeline, t1, [
        TimelineEntry.make({
          kind: 'started',
          author: sam,
          text: 'Deploys\n\nWho owns prod?',
        }),
        TimelineEntry.make({ kind: 'message', author: fixer, text: 'I do' }),
        TimelineEntry.make({
          kind: 'labeled',
          author: fixer,
          text: 'team=infra kind=q',
        }),
        TimelineEntry.make({
          kind: 'labeled',
          author: fixer,
          text: 'team=infra',
        }),
      ]),
    ),
  );

  it.effect(
    'one agent claims a task; others are refused until it completes',
    () =>
      story(
        as(sam),
        Story.when(CreateTask.make({ threadId: t1.id, ...bug })),
        Story.then(t1, bugCreated),
        as(fixer),
        Story.query(ReadyTasks, { channel: dev, labels: ['kind=bug'] }, [
          {
            threadId: t1.id,
            title: 'Checkout 500s',
            author: sam,
            labels: ['kind=bug'],
          },
        ]),
        Story.query(ReadyTasks, { channel: dev, labels: ['kind=feature'] }, []),
        Story.when(ClaimTask.make({ threadId: t1.id }), {
          commandId: 'claim-1',
        }),
        Story.then(
          t1,
          TaskClaimed.make({
            by: fixer,
            claim: 'claim-1',
            leaseUntil: T0 + 30 * MINUTE,
          }),
        ),
        Story.replied({ leaseUntil: T0 + 30 * MINUTE }),
        Story.query(ReadyTasks, { channel: dev }, []),
        as(reviewer),
        Story.when(ClaimTask.make({ threadId: t1.id })),
        Story.rejected(
          AlreadyClaimed.make({ by: fixer, leaseUntil: T0 + 30 * MINUTE }),
        ),
        Story.when(CompleteTask.make({ threadId: t1.id })),
        Story.rejected(
          NotYourClaim.make({
            status: {
              _tag: 'Claimed',
              by: fixer,
              claim: 'claim-1',
              leaseUntil: T0 + 30 * MINUTE,
            },
          }),
        ),
        as(fixer),
        Story.advance('10 minutes'),
        Story.when(RenewLease.make({ threadId: t1.id, leaseSeconds: 3600 })),
        Story.then(
          t1,
          LeaseRenewed.make({
            by: fixer,
            claim: 'claim-1',
            leaseUntil: T0 + 70 * MINUTE,
          }),
        ),
        Story.replied({ leaseUntil: T0 + 70 * MINUTE }),
        // The first lease's end passes: the renewal replaced its deadline.
        Story.advance('25 minutes'),
        Story.then(t1),
        Story.when(
          CompleteTask.make({
            threadId: t1.id,
            note: 'Can I get a review? #812',
          }),
        ),
        Story.then(
          t1,
          TaskCompleted.make({
            by: fixer,
            note: 'Can I get a review? #812',
            dependents: [],
          }),
        ),
        Story.when(CompleteTask.make({ threadId: t1.id })),
        Story.then(t1),
        Story.when(ClaimTask.make({ threadId: t1.id })),
        Story.rejected(NotReady.make({ status: { _tag: 'Done', by: fixer } })),
        // The lease's deadline fires after completion and records nothing.
        Story.advance('1 hour'),
        Story.then(t1),
        Story.view(ChannelBoard, dev, (board) =>
          expect(board?.threads[t1.id]?.task).toEqual({
            _tag: 'Done',
            by: fixer,
          }),
        ),
      ),
  );

  it.effect(
    'a lease that is not renewed lapses, and the task is ready again',
    () =>
      story(
        Story.given(t1, bugCreated),
        as(fixer),
        Story.when(ClaimTask.make({ threadId: t1.id, leaseSeconds: 60 }), {
          commandId: 'claim-1',
        }),
        Story.then(
          t1,
          TaskClaimed.make({
            by: fixer,
            claim: 'claim-1',
            leaseUntil: T0 + MINUTE,
          }),
        ),
        Story.advance('1 minute'),
        Story.then(t1, LeaseExpired.make({ by: fixer, claim: 'claim-1' })),
        Story.when(RenewLease.make({ threadId: t1.id })),
        Story.rejected(NotYourClaim.make({ status: { _tag: 'Ready' } })),
        as(reviewer),
        Story.query(ReadyTasks, { channel: dev }, ready(t1)),
        Story.when(ClaimTask.make({ threadId: t1.id }), {
          commandId: 'claim-2',
        }),
        Story.then(
          t1,
          TaskClaimed.make({
            by: reviewer,
            claim: 'claim-2',
            leaseUntil: T0 + 31 * MINUTE,
          }),
        ),
        Story.when(
          ReleaseTask.make({ threadId: t1.id, note: 'out of my depth' }),
        ),
        Story.then(
          t1,
          TaskReleased.make({ by: reviewer, note: 'out of my depth' }),
        ),
        Story.advance('30 minutes'),
        Story.then(t1),
      ),
  );

  it.effect(
    'a task waits for its dependencies, created before or after it',
    () =>
      story(
        as(sam),
        // t-2 (the fix) exists; t-3 (a migration) does not yet.
        Story.when(CreateTask.make({ threadId: t2.id, ...bug })),
        Story.then(t2, bugCreated),
        Story.when(
          CreateTask.make({
            threadId: t1.id,
            channel: dev,
            title: 'Review the fix',
            text: 'Review t-2 once t-3 lands',
            labels: ['kind=review'],
            dependsOn: [t2.id, t3.id, t2.id],
          }),
        ),
        Story.then(
          t1,
          TaskCreated.make({
            channel: dev,
            title: 'Review the fix',
            text: 'Review t-2 once t-3 lands',
            labels: ['kind=review'],
            author: sam,
            waitingOn: [t2.id, t3.id],
          }),
        ),
        Story.then(
          t2,
          DependentRegistered.make({ dependent: t1.id, done: false }),
        ),
        Story.then(
          t3,
          DependentRegistered.make({ dependent: t1.id, done: false }),
        ),
        as(reviewer),
        Story.when(ClaimTask.make({ threadId: t1.id })),
        Story.rejected(
          NotReady.make({
            status: { _tag: 'Blocked', waitingOn: [t2.id, t3.id] },
          }),
        ),
        Story.query(ReadyTasks, { channel: dev, labels: ['kind=review'] }, []),
        as(fixer),
        Story.when(ClaimTask.make({ threadId: t2.id }), {
          commandId: 'claim-fix',
        }),
        Story.then(
          t2,
          TaskClaimed.make({
            by: fixer,
            claim: 'claim-fix',
            leaseUntil: T0 + 30 * MINUTE,
          }),
        ),
        Story.when(CompleteTask.make({ threadId: t2.id })),
        Story.then(
          t2,
          TaskCompleted.make({ by: fixer, note: null, dependents: [t1.id] }),
        ),
        Story.then(
          t1,
          DependencyDone.make({ dependency: t2.id, waitingOn: [t3.id] }),
        ),
        // The migration is created after the review that waits for it.
        as(sam),
        Story.when(
          CreateTask.make({
            threadId: t3.id,
            channel: dev,
            title: 'Migrate',
            text: 'Run it',
          }),
        ),
        Story.then(
          t3,
          TaskCreated.make({
            channel: dev,
            title: 'Migrate',
            text: 'Run it',
            labels: [],
            author: sam,
            waitingOn: [],
          }),
        ),
        as(fixer),
        Story.when(ClaimTask.make({ threadId: t3.id }), {
          commandId: 'claim-migrate',
        }),
        Story.then(
          t3,
          TaskClaimed.make({
            by: fixer,
            claim: 'claim-migrate',
            leaseUntil: T0 + 30 * MINUTE,
          }),
        ),
        Story.when(CompleteTask.make({ threadId: t3.id })),
        Story.then(
          t3,
          TaskCompleted.make({ by: fixer, note: null, dependents: [t1.id] }),
        ),
        Story.then(
          t1,
          DependencyDone.make({ dependency: t3.id, waitingOn: [] }),
        ),
        as(reviewer),
        Story.query(
          ReadyTasks,
          { channel: dev, labels: ['kind=review'] },
          ready(t1),
        ),
        Story.emitted(ThreadTimeline, t1, (entries) =>
          expect(entries.at(-1)?.event).toEqual(
            TimelineEntry.make({
              kind: 'ready',
              author: ActorName.make('board'),
              text: 't-3 is done',
            }),
          ),
        ),
      ),
  );

  it.effect(
    'a dependency that is already done unblocks its dependent at once',
    () =>
      story(
        Story.given(
          t2,
          bugCreated,
          TaskClaimed.make({ by: fixer, claim: 'c', leaseUntil: T0 + MINUTE }),
          TaskCompleted.make({ by: fixer, note: null, dependents: [] }),
        ),
        as(sam),
        Story.when(
          CreateTask.make({
            threadId: t1.id,
            ...bug,
            title: 'Review',
            dependsOn: [t2.id],
          }),
        ),
        Story.then(
          t1,
          TaskCreated.make({
            ...bug,
            title: 'Review',
            author: sam,
            waitingOn: [t2.id],
          }),
          DependencyDone.make({ dependency: t2.id, waitingOn: [] }),
        ),
        Story.then(
          t2,
          DependentRegistered.make({ dependent: t1.id, done: true }),
        ),
        Story.when(
          CreateTask.make({ threadId: t3.id, ...bug, dependsOn: [t3.id] }),
        ),
        Story.rejected(DependsOnItself.make()),
      ),
  );

  it.effect('a follow-up is posted in its thread when it is due', () =>
    story(
      Story.given(t1, bugCreated),
      as(fixer),
      Story.when(
        ScheduleFollowUp.make({
          threadId: t1.id,
          text: 'Check CI on #812',
          inSeconds: 300,
        }),
        { commandId: 'f-1' },
      ),
      Story.then(
        t1,
        FollowUpScheduled.make({
          followUpId: 'f-1',
          text: 'Check CI on #812',
          at: T0 + 5 * MINUTE,
          by: fixer,
        }),
      ),
      Story.replied({ followUpId: 'f-1', at: T0 + 5 * MINUTE }),
      Story.advance('4 minutes'),
      Story.then(t1),
      Story.advance('1 minute'),
      Story.then(
        t1,
        FollowUpDelivered.make({
          followUpId: 'f-1',
          text: 'Check CI on #812',
          by: fixer,
        }),
      ),
      Story.view(ThreadSummary, t1, { replies: 1 }),
    ),
  );
});
