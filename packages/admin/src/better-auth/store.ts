import { Effect, Option, Schema } from 'effect';

import { AccountStoreFailed } from '../core/errors.ts';

// What Better Auth rejected with, kept on this side of the response.
class StoreRejected extends Schema.TaggedError<
  StoreRejected,
  { readonly brand: unique symbol }
>()('shoemaker-admin/better-auth/store/StoreRejected', {
  cause: Schema.Defect(),
}) {}

// A call into Better Auth or its adapter. A rejection fails as
// AccountStoreFailed, which says what was being done; its cause, which may
// hold the row or token the call carried, goes to the server's log only.
// `known` names a rejection the caller can tell apart and answer itself.
export const storeCallOr = <A, E>(
  action: string,
  call: () => PromiseLike<A>,
  known: (cause: unknown) => Option.Option<E>,
) =>
  Effect.tryPromise({
    try: call,
    catch: (cause) => StoreRejected.make({ cause }),
  }).pipe(
    Effect.catchTag(
      'shoemaker-admin/better-auth/store/StoreRejected',
      Effect.fnUntraced(function* ({ cause }) {
        const answer = known(cause);

        if (Option.isSome(answer)) return yield* Effect.fail(answer.value);
        yield* Effect.logError('admin.account_store_failed', cause).pipe(
          Effect.annotateLogs({ action }),
        );

        return yield* AccountStoreFailed.make({
          message: `Better Auth could not ${action}.`,
        });
      }),
    ),
  );

export const storeCall = <A>(action: string, call: () => PromiseLike<A>) =>
  storeCallOr(action, call, () => Option.none());
