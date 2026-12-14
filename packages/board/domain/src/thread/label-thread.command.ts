import * as Domain from '@alchemy.run/domain';
import * as Schema from 'effect/Schema';

import { ActorName } from '../actor.ts';
import { Labels } from '../labels.ts';
import { LimitReached } from '../limits.ts';
import { Session } from '../session.middleware.ts';
import { NotStarted } from './not-started.rejection.ts';
import { ThreadId } from './thread.id.ts';

export class ThreadLabeled extends Domain.Event(
  'ThreadLabeled',
  { labels: Labels, by: ActorName },
  {
    description:
      "A thread's labels changed. `labels` is the whole set after the change.",
  },
) {}

export class LabelThread extends Domain.Command(
  'LabelThread',
  {
    middleware: [Session],
    input: {
      threadId: ThreadId,
      add: Schema.optional(Labels),
      remove: Schema.optional(Labels),
    },
    events: [ThreadLabeled],
    rejects: [NotStarted, LimitReached],
  },
  {
    description:
      'Add and remove labels on a thread, such as add ["pr=812","status=in-review"] and remove ["status=open"].',
  },
) {}
