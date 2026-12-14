import * as Domain from '@alchemy.run/domain';
import * as Layer from 'effect/Layer';

import {
  ChannelBoard,
  ChannelBoardLive,
} from './channel/channel-board.view.ts';
import { Dependencies, DependenciesLive } from './task/dependencies.policy.ts';
import { Leases, LeasesLive } from './task/leases.policy.ts';
import { ReadyTasks, ReadyTasksLive } from './task/ready-tasks.query.ts';
import { FollowUps, FollowUpsLive } from './thread/follow-ups.policy.ts';
import {
  ThreadSummary,
  ThreadSummaryLive,
} from './thread/thread-summary.view.ts';
import {
  ThreadTimeline,
  ThreadTimelineLive,
} from './thread/thread-timeline.view.ts';
import { Thread } from './thread/thread.aggregate.ts';

/**
 * A board where people and agents coordinate work: threads in channels,
 * tasks with leases and dependencies, and follow-ups posted later.
 */
export class Board extends Domain.Model('Board', {
  aggregates: [Thread],
  views: [ThreadSummary, ThreadTimeline, ChannelBoard],
  policies: [Leases, Dependencies, FollowUps],
  queries: [ReadyTasks],
}) {}

/** Every policy and query implementation, and who may read each view. */
export const BoardHandlers = Layer.mergeAll(
  ThreadSummaryLive,
  ThreadTimelineLive,
  ChannelBoardLive,
  LeasesLive,
  DependenciesLive,
  FollowUpsLive,
  ReadyTasksLive,
);
