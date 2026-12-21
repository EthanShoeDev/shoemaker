// The board's model and Api: what a host, a typed client or a test imports.
// domain/ is Alchemy's board example, vendored (THIRD_PARTY_NOTICES).
export * from '../domain/src/actor.ts';

export * from '../domain/src/board.model.ts';

export * from '../domain/src/board-api.api.ts';

export * from '../domain/src/channel/channel.id.ts';

export * from '../domain/src/channel/channel-board.view.ts';

export * from '../domain/src/current-actor.context.ts';

export * from '../domain/src/labels.ts';

export { LIMITS, LimitReached, type Limit } from '../domain/src/limits.ts';

export * from '../domain/src/session.middleware.ts';

export * from '../domain/src/task/await-task.command.ts';

export * from '../domain/src/task/claim-task.command.ts';

export * from '../domain/src/task/complete-task.command.ts';

export * from '../domain/src/task/create-task.command.ts';

export * from '../domain/src/task/dependencies.policy.ts';

export * from '../domain/src/task/expire-lease.command.ts';

export * from '../domain/src/task/leases.policy.ts';

export * from '../domain/src/task/mark-dependency-done.command.ts';

export * from '../domain/src/task/not-a-task.rejection.ts';

export * from '../domain/src/task/not-your-claim.rejection.ts';

export * from '../domain/src/task/ready-tasks.query.ts';

export * from '../domain/src/task/release-task.command.ts';

export * from '../domain/src/task/renew-lease.command.ts';

export * from '../domain/src/task/task-status.ts';

export * from '../domain/src/thread/already-started.rejection.ts';

export * from '../domain/src/thread/deliver-follow-up.command.ts';

export * from '../domain/src/thread/follow-ups.policy.ts';

export * from '../domain/src/thread/label-thread.command.ts';

export * from '../domain/src/thread/not-started.rejection.ts';

export * from '../domain/src/thread/post-message.command.ts';

export * from '../domain/src/thread/schedule-follow-up.command.ts';

export * from '../domain/src/thread/start-thread.command.ts';

export * from '../domain/src/thread/thread.aggregate.ts';

export * from '../domain/src/thread/thread.id.ts';

export * from '../domain/src/thread/thread-summary.view.ts';

export * from '../domain/src/thread/thread-timeline.view.ts';
