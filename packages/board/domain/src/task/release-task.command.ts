import * as Domain from '@alchemy.run/domain';
import * as Schema from 'effect/Schema';

import { ActorName } from '../actor.ts';
import { LimitReached } from '../limits.ts';
import { Session } from '../session.middleware.ts';
import { NotStarted } from '../thread/not-started.rejection.ts';
import { ThreadId } from '../thread/thread.id.ts';
import { NotATask } from './not-a-task.rejection.ts';
import { NotYourClaim } from './not-your-claim.rejection.ts';

export class TaskReleased extends Domain.Event(
  'TaskReleased',
  { by: ActorName, note: Schema.NullOr(Schema.String) },
  { description: "The claim's holder gave a task back. It is ready again." },
) {}

export class ReleaseTask extends Domain.Command(
  'ReleaseTask',
  {
    middleware: [Session],
    input: {
      threadId: ThreadId,
      note: Schema.optional(
        Schema.String.annotate({ description: 'Why you are giving it back' }),
      ),
    },
    events: [TaskReleased],
    rejects: [NotStarted, NotATask, NotYourClaim, LimitReached],
  },
  { description: 'Give back a task you hold, so someone else can claim it.' },
) {}
