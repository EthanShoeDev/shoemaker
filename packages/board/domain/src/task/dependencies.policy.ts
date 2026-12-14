import * as Domain from '@alchemy.run/domain';
import * as Effect from 'effect/Effect';
import * as Match from 'effect/Match';

import { Thread } from '../thread/thread.aggregate.ts';
import type { ThreadId } from '../thread/thread.id.ts';
import { AwaitTask, DependentRegistered } from './await-task.command.ts';
import { TaskCompleted } from './complete-task.command.ts';
import { TaskCreated } from './create-task.command.ts';
import { MarkDependencyDone } from './mark-dependency-done.command.ts';

/**
 * Connects tasks to the tasks they wait for. A new task registers with each
 * dependency; a dependency tells its dependents when it is done, or at once
 * when it already was. Every command it sends records nothing twice, so a
 * redelivered event changes nothing.
 */
export class Dependencies extends Domain.Policy('Dependencies', {
  from: Thread,
  on: [TaskCreated, DependentRegistered, TaskCompleted],
}) {}

export const DependenciesLive = Dependencies.toLayer(
  Effect.gen(function* () {
    const threads = yield* Thread;
    const done = (dependent: ThreadId, dependency: ThreadId) =>
      threads.send(
        MarkDependencyDone.make({ threadId: dependent, dependency }),
      );
    return Effect.fn(function* ({ source, event }) {
      yield* Match.valueTags(event, {
        TaskCreated: (created) =>
          Effect.forEach(
            created.waitingOn,
            (dependency) =>
              threads.send(
                AwaitTask.make({ threadId: dependency, dependent: source.id }),
              ),
            { concurrency: 1, discard: true },
          ),
        DependentRegistered: (registered) =>
          registered.done ? done(registered.dependent, source.id) : Effect.void,
        TaskCompleted: (completed) =>
          Effect.forEach(
            completed.dependents,
            (dependent) => done(dependent, source.id),
            { concurrency: 1, discard: true },
          ),
      });
    });
  }),
);
