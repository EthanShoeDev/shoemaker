import { Effect, flow, Schema } from 'effect';

import { MalformedRecord } from './errors.ts';

// Reads what Better Auth or the database answered. What does not fit fails as
// a MalformedRecord, which names the record and keeps none of its values.
export const decodeRecord = <S extends Schema.Constraint>(
  schema: S,
  record: string,
) =>
  flow(
    Schema.decodeUnknownEffect(schema),
    Effect.mapError(() => MalformedRecord.make({ record })),
  );
