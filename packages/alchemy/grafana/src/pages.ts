import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';

interface Page<A> {
  readonly items: ReadonlyArray<A>;
  readonly metadata?: { readonly continue?: string | undefined } | undefined;
}

/** Every item of a list, following its `continue` token page by page. */
export const allPages = <A, E, R>(
  list: (page: { continue?: string }) => Effect.Effect<Page<A>, E, R>,
) =>
  Stream.paginate<string | undefined, A, E, R>(undefined, (token) =>
    Effect.map(list(token === undefined ? {} : { continue: token }), (page) => {
      const next = page.metadata?.continue;

      return [
        page.items,
        next === undefined || next === '' ? Option.none() : Option.some(next),
      ] as const;
    }),
  ).pipe(Stream.runCollect);
