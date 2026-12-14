import * as Domain from '@alchemy.run/domain';
import * as Arr from 'effect/Array';
import * as DateTime from 'effect/DateTime';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';

import { ActorName } from '../actor.ts';
import { ChannelId } from '../channel/channel.id.ts';
import { CurrentActor } from '../current-actor.context.ts';
import { Labels } from '../labels.ts';
import { firstBroken, labelsBroken, LIMITS, tooLong } from '../limits.ts';
import { AwaitTask, DependentRegistered } from '../task/await-task.command.ts';
import {
  AlreadyClaimed,
  ClaimTask,
  NotReady,
  TaskClaimed,
} from '../task/claim-task.command.ts';
import { CompleteTask, TaskCompleted } from '../task/complete-task.command.ts';
import {
  CreateTask,
  DependsOnItself,
  TaskCreated,
} from '../task/create-task.command.ts';
import { ExpireLease, LeaseExpired } from '../task/expire-lease.command.ts';
import {
  DependencyDone,
  MarkDependencyDone,
} from '../task/mark-dependency-done.command.ts';
import { NotATask } from '../task/not-a-task.rejection.ts';
import { NotYourClaim } from '../task/not-your-claim.rejection.ts';
import { ReleaseTask, TaskReleased } from '../task/release-task.command.ts';
import { LeaseRenewed, RenewLease } from '../task/renew-lease.command.ts';
import { DEFAULT_LEASE_SECONDS, TaskStatus } from '../task/task-status.ts';
import { AlreadyStarted } from './already-started.rejection.ts';
import {
  DeliverFollowUp,
  FollowUpDelivered,
} from './deliver-follow-up.command.ts';
import { LabelThread, ThreadLabeled } from './label-thread.command.ts';
import { NotStarted } from './not-started.rejection.ts';
import { MessagePosted, PostMessage } from './post-message.command.ts';
import {
  FollowUpScheduled,
  ScheduleFollowUp,
} from './schedule-follow-up.command.ts';
import { StartThread, ThreadStarted } from './start-thread.command.ts';
import { ThreadId } from './thread.id.ts';

export const ThreadState = Schema.Union([
  // A task that others depend on may be told so before it is created.
  Schema.TaggedStruct('Unstarted', { dependents: Schema.Array(ThreadId) }),
  Schema.TaggedStruct('Open', {
    channel: ChannelId,
    title: Schema.String,
    labels: Labels,
    author: ActorName,
    /** `null` for a conversation; a task's status otherwise. */
    task: Schema.NullOr(TaskStatus),
    /** The tasks that wait for this one. */
    dependents: Schema.Array(ThreadId),
    /** Entries callers added (LIMITS.entries). Optional, so a state stored before the limits decodes. */
    entries: Schema.optionalKey(Schema.Int),
    /** Follow-ups scheduled and not yet posted (LIMITS.followUps). */
    pendingFollowUps: Schema.optionalKey(Schema.Int),
  }),
]).pipe(Schema.toTaggedUnion('_tag'));
export type ThreadState = typeof ThreadState.Type;

/** The started thread, or the rejection. Every command on a thread starts from it. */
const started = (thread: ThreadState) =>
  Predicate.isTagged(thread, 'Open')
    ? Effect.succeed(thread)
    : Effect.fail(NotStarted.make());

/** The started thread's task, or the rejection. */
const taskOf = (thread: ThreadState) =>
  Effect.flatMap(started(thread), (open) =>
    open.task === null
      ? Effect.fail(NotATask.make())
      : Effect.succeed(open.task),
  );

/** The task's claim, when `actor` holds it. */
const heldBy = (task: TaskStatus, actor: ActorName) =>
  Predicate.isTagged(task, 'Claimed') && task.by === actor ? task : undefined;

const leaseEnd = (now: DateTime.Utc, seconds: number | undefined) =>
  DateTime.toEpochMillis(now) + (seconds ?? DEFAULT_LEASE_SECONDS) * 1000;

/** Each id once, in order. */
const unique = <A>(items: ReadonlyArray<A>): ReadonlyArray<A> => {
  const seen: Array<A> = [];
  for (const item of items) if (!seen.includes(item)) seen.push(item);
  return seen;
};

/** `labels` without `remove`, then with `add`, each label once. */
const relabel = (labels: Labels, add: Labels, remove: Labels): Labels =>
  unique([...Arr.filter(labels, (label) => !remove.includes(label)), ...add]);

const withTask = (thread: ThreadState, task: TaskStatus): ThreadState =>
  Predicate.isTagged(thread, 'Open') ? { ...thread, task } : thread;

/** Whether `more` entries would take the thread past its limit. */
const full = (thread: ThreadState, more = 1) =>
  Predicate.isTagged(thread, 'Open') &&
  (thread.entries ?? 0) + more > LIMITS.entries;

/** One more entry a caller added. */
const entry = (thread: ThreadState): ThreadState =>
  Predicate.isTagged(thread, 'Open')
    ? { ...thread, entries: (thread.entries ?? 0) + 1 }
    : thread;

const pending = (thread: ThreadState, change: number): ThreadState =>
  Predicate.isTagged(thread, 'Open')
    ? {
        ...thread,
        pendingFollowUps: Math.max(0, (thread.pendingFollowUps ?? 0) + change),
      }
    : thread;

/**
 * One thread on the board: a conversation in a channel, which may also be a
 * task. A task is claimed by one actor at a time, under a lease that lapses
 * unless renewed, and waits for the tasks it depends on. Claims, renewals,
 * completions and expiries race on this one instance, so one of them wins.
 */
export class Thread extends Domain.Aggregate(
  'Thread',
  {
    id: ThreadId,
    state: ThreadState,
    initial: ThreadState.cases.Unstarted.make({ dependents: [] }),
    commands: [
      StartThread,
      CreateTask,
      PostMessage,
      LabelThread,
      ScheduleFollowUp,
      DeliverFollowUp,
      ClaimTask,
      RenewLease,
      CompleteTask,
      ReleaseTask,
      ExpireLease,
      AwaitTask,
      MarkDependencyDone,
    ],
    keyOf: (command) => command.threadId,
    decide: {
      StartThread: Effect.fn(function* (thread, cmd, { id }) {
        if (Predicate.isTagged(thread, 'Open'))
          return yield* AlreadyStarted.make({ channel: thread.channel });
        const labels = unique(cmd.labels ?? []);
        const refused = firstBroken({
          id: tooLong('id', id) || tooLong('id', cmd.channel),
          title: tooLong('title', cmd.title),
          text: tooLong('text', cmd.text),
          ...labelsBroken(labels),
        });
        if (refused) return yield* refused;
        return [
          ThreadStarted.make({
            channel: cmd.channel,
            title: cmd.title,
            text: cmd.text,
            labels,
            author: yield* CurrentActor,
          }),
        ];
      }),
      CreateTask: Effect.fn(function* (thread, cmd, { id }) {
        if (Predicate.isTagged(thread, 'Open'))
          return yield* AlreadyStarted.make({ channel: thread.channel });
        const dependsOn = cmd.dependsOn ?? [];
        if (dependsOn.includes(id)) return yield* DependsOnItself.make();
        const labels = unique(cmd.labels ?? []);
        const waitingOn = unique(dependsOn);
        const refused = firstBroken({
          id: Arr.some([id, cmd.channel, ...waitingOn], (name) =>
            tooLong('id', name),
          ),
          title: tooLong('title', cmd.title),
          text: tooLong('text', cmd.text),
          ...labelsBroken(labels),
          dependencies: waitingOn.length > LIMITS.dependencies,
        });
        if (refused) return yield* refused;
        return [
          TaskCreated.make({
            channel: cmd.channel,
            title: cmd.title,
            text: cmd.text,
            labels,
            author: yield* CurrentActor,
            waitingOn,
          }),
        ];
      }),
      PostMessage: Effect.fn(function* (thread, cmd) {
        const open = yield* started(thread);
        const refused = firstBroken({
          text: tooLong('text', cmd.text),
          entries: full(open),
        });
        if (refused) return yield* refused;
        return [
          MessagePosted.make({ text: cmd.text, author: yield* CurrentActor }),
        ];
      }),
      LabelThread: Effect.fn(function* (thread, cmd) {
        const open = yield* started(thread);
        const labels = relabel(open.labels, cmd.add ?? [], cmd.remove ?? []);
        // A thread from before the limits may hold more labels; it can still shed some.
        const refused = firstBroken({
          labels:
            labels.length > open.labels.length && labels.length > LIMITS.labels,
          label: labelsBroken(cmd.add ?? []).label,
          entries: full(open),
        });
        if (refused) return yield* refused;
        return [
          ThreadLabeled.make({
            labels,
            by: yield* CurrentActor,
          }),
        ];
      }),
      ScheduleFollowUp: Effect.fn(function* (thread, cmd, { commandId, now }) {
        const open = yield* started(thread);
        const waiting = open.pendingFollowUps ?? 0;
        const refused = firstBroken({
          text: tooLong('text', cmd.text),
          followUps: waiting >= LIMITS.followUps,
          // This one and its delivery, and every delivery still to come.
          entries: full(open, waiting + 2),
        });
        if (refused) return yield* refused;
        return [
          FollowUpScheduled.make({
            followUpId: commandId,
            text: cmd.text,
            at: DateTime.toEpochMillis(now) + cmd.inSeconds * 1000,
            by: yield* CurrentActor,
          }),
        ];
      }),
      DeliverFollowUp: (thread, cmd) =>
        Predicate.isTagged(thread, 'Open')
          ? [
              FollowUpDelivered.make({
                followUpId: cmd.followUpId,
                text: cmd.text,
                by: cmd.by,
              }),
            ]
          : [],
      ClaimTask: Effect.fn(function* (thread, cmd, { commandId, now }) {
        const task = yield* taskOf(thread);
        const refused = firstBroken({ entries: full(thread) });
        if (refused) return yield* refused;
        const actor = yield* CurrentActor;
        const leaseUntil = leaseEnd(now, cmd.leaseSeconds);
        if (Predicate.isTagged(task, 'Claimed')) {
          // Claiming again renews your own claim.
          if (task.by === actor)
            return [
              TaskClaimed.make({ by: actor, claim: task.claim, leaseUntil }),
            ];
          // A lapsed lease no longer holds the task, even before it is expired.
          if (task.leaseUntil > DateTime.toEpochMillis(now)) {
            return yield* AlreadyClaimed.make({
              by: task.by,
              leaseUntil: task.leaseUntil,
            });
          }
        } else if (!Predicate.isTagged(task, 'Ready')) {
          return yield* NotReady.make({ status: task });
        }
        return [TaskClaimed.make({ by: actor, claim: commandId, leaseUntil })];
      }),
      RenewLease: Effect.fn(function* (thread, cmd, { now }) {
        const task = yield* taskOf(thread);
        const actor = yield* CurrentActor;
        const held = heldBy(task, actor);
        if (held === undefined)
          return yield* NotYourClaim.make({ status: task });
        const refused = firstBroken({ entries: full(thread) });
        if (refused) return yield* refused;
        return [
          LeaseRenewed.make({
            by: actor,
            claim: held.claim,
            leaseUntil: leaseEnd(now, cmd.leaseSeconds),
          }),
        ];
      }),
      CompleteTask: Effect.fn(function* (thread, cmd) {
        const task = yield* taskOf(thread);
        const actor = yield* CurrentActor;
        // Completing a task you already completed changes nothing.
        if (Predicate.isTagged(task, 'Done') && task.by === actor) return [];
        if (heldBy(task, actor) === undefined)
          return yield* NotYourClaim.make({ status: task });
        // Never refused for the entry limit: whoever holds a task can finish it.
        const refused = firstBroken({ text: tooLong('text', cmd.note) });
        if (refused) return yield* refused;
        return [
          TaskCompleted.make({
            by: actor,
            note: cmd.note ?? null,
            dependents: Predicate.isTagged(thread, 'Open')
              ? thread.dependents
              : [],
          }),
        ];
      }),
      ReleaseTask: Effect.fn(function* (thread, cmd) {
        const task = yield* taskOf(thread);
        const actor = yield* CurrentActor;
        if (heldBy(task, actor) === undefined)
          return yield* NotYourClaim.make({ status: task });
        // Never refused for the entry limit: whoever holds a task can let it go.
        const refused = firstBroken({ text: tooLong('text', cmd.note) });
        if (refused) return yield* refused;
        return [TaskReleased.make({ by: actor, note: cmd.note ?? null })];
      }),
      ExpireLease: (thread, cmd, { now }) => {
        const task = Predicate.isTagged(thread, 'Open') ? thread.task : null;
        return Predicate.isTagged(task, 'Claimed') &&
          task.claim === cmd.claim &&
          task.leaseUntil <= DateTime.toEpochMillis(now)
          ? [LeaseExpired.make({ by: task.by, claim: task.claim })]
          : [];
      },
      AwaitTask: (thread, cmd) =>
        thread.dependents.includes(cmd.dependent)
          ? []
          : [
              DependentRegistered.make({
                dependent: cmd.dependent,
                done:
                  Predicate.isTagged(thread, 'Open') &&
                  Predicate.isTagged(thread.task, 'Done'),
              }),
            ],
      MarkDependencyDone: (thread, cmd) => {
        const task = Predicate.isTagged(thread, 'Open') ? thread.task : null;
        return Predicate.isTagged(task, 'Blocked') &&
          task.waitingOn.includes(cmd.dependency)
          ? [
              DependencyDone.make({
                dependency: cmd.dependency,
                waitingOn: Arr.filter(
                  task.waitingOn,
                  (dep) => dep !== cmd.dependency,
                ),
              }),
            ]
          : [];
      },
    },
    evolve: {
      ThreadStarted: (thread, e) =>
        ThreadState.cases.Open.make({
          channel: e.channel,
          title: e.title,
          labels: e.labels,
          author: e.author,
          task: null,
          dependents: thread.dependents,
          entries: 1,
          pendingFollowUps: 0,
        }),
      TaskCreated: (thread, e) =>
        ThreadState.cases.Open.make({
          channel: e.channel,
          title: e.title,
          labels: e.labels,
          author: e.author,
          task:
            e.waitingOn.length > 0
              ? TaskStatus.cases.Blocked.make({ waitingOn: e.waitingOn })
              : TaskStatus.cases.Ready.make({}),
          dependents: thread.dependents,
          entries: 1,
          pendingFollowUps: 0,
        }),
      MessagePosted: (thread) => entry(thread),
      ThreadLabeled: (thread, e) =>
        entry(
          Predicate.isTagged(thread, 'Open')
            ? { ...thread, labels: e.labels }
            : thread,
        ),
      FollowUpScheduled: (thread) => entry(pending(thread, 1)),
      FollowUpDelivered: (thread) => entry(pending(thread, -1)),
      TaskClaimed: (thread, e) =>
        entry(
          withTask(
            thread,
            TaskStatus.cases.Claimed.make({
              by: e.by,
              claim: e.claim,
              leaseUntil: e.leaseUntil,
            }),
          ),
        ),
      LeaseRenewed: (thread, e) =>
        entry(
          withTask(
            thread,
            TaskStatus.cases.Claimed.make({
              by: e.by,
              claim: e.claim,
              leaseUntil: e.leaseUntil,
            }),
          ),
        ),
      TaskCompleted: (thread, e) =>
        entry(withTask(thread, TaskStatus.cases.Done.make({ by: e.by }))),
      TaskReleased: (thread) =>
        entry(withTask(thread, TaskStatus.cases.Ready.make({}))),
      LeaseExpired: (thread) =>
        withTask(thread, TaskStatus.cases.Ready.make({})),
      DependentRegistered: (thread, e) => ({
        ...thread,
        dependents: [...thread.dependents, e.dependent],
      }),
      DependencyDone: (thread, e) =>
        withTask(
          thread,
          e.waitingOn.length > 0
            ? TaskStatus.cases.Blocked.make({ waitingOn: e.waitingOn })
            : TaskStatus.cases.Ready.make({}),
        ),
    },
    reply: {
      ClaimTask: (thread) => ({
        leaseUntil:
          Predicate.isTagged(thread, 'Open') &&
          Predicate.isTagged(thread.task, 'Claimed')
            ? thread.task.leaseUntil
            : 0,
      }),
      RenewLease: (thread) => ({
        leaseUntil:
          Predicate.isTagged(thread, 'Open') &&
          Predicate.isTagged(thread.task, 'Claimed')
            ? thread.task.leaseUntil
            : 0,
      }),
      ScheduleFollowUp: (_, events) =>
        Option.match(
          Arr.findFirst(events, (e) =>
            Predicate.isTagged(e, 'FollowUpScheduled')
              ? Option.some(e)
              : Option.none(),
          ),
          {
            onNone: () => ({ followUpId: '', at: 0 }),
            onSome: (scheduled) => ({
              followUpId: scheduled.followUpId,
              at: scheduled.at,
            }),
          },
        ),
    },
    invariants: {
      /** A blocked task waits for at least one other task. */
      ABlockedTaskWaitsOnSomething: (thread) =>
        !Predicate.isTagged(thread, 'Open') ||
        !Predicate.isTagged(thread.task, 'Blocked') ||
        thread.task.waitingOn.length > 0,
    },
    transitions: {
      /** A done task stays done: nothing claims, releases or expires it again. */
      ADoneTaskStaysDone: ({ before, after }) =>
        !Predicate.isTagged(before, 'Open') ||
        !Predicate.isTagged(before.task, 'Done') ||
        (Predicate.isTagged(after, 'Open') &&
          Predicate.isTagged(after.task, 'Done')),
      /** A conversation never turns into a task, nor a task into a conversation. */
      AThreadKeepsItsKind: ({ before, after }) =>
        !Predicate.isTagged(before, 'Open') ||
        (Predicate.isTagged(after, 'Open') &&
          (before.task === null) === (after.task === null)),
    },
  },
  {
    description:
      'A thread on the board: a conversation in a channel, which may be a task.',
  },
) {}
