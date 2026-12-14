import * as Domain from '@alchemy.run/domain';
import * as Schema from 'effect/Schema';

import { ActorName } from '../actor.ts';
import { LimitReached } from '../limits.ts';
import { Session } from '../session.middleware.ts';
import { NotStarted } from '../thread/not-started.rejection.ts';
import { ThreadId } from '../thread/thread.id.ts';
import { NotATask } from './not-a-task.rejection.ts';
import { NotYourClaim } from './not-your-claim.rejection.ts';
import { LeaseSeconds } from './task-status.ts';

export class LeaseRenewed extends Domain.Event(
  'LeaseRenewed',
  { by: ActorName, claim: Schema.String, leaseUntil: Schema.Int },
  { description: "The claim's holder extended its lease to `leaseUntil`." },
) {}

export class RenewLease extends Domain.Command(
  'RenewLease',
  {
    middleware: [Session],
    input: { threadId: ThreadId, leaseSeconds: Schema.optional(LeaseSeconds) },
    events: [LeaseRenewed],
    rejects: [NotStarted, NotATask, NotYourClaim, LimitReached],
    reply: { leaseUntil: Schema.Int },
  },
  {
    description:
      'Extend your claim on a task: it then lasts leaseSeconds from now.',
  },
) {}
