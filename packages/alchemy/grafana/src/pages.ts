import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';

interface Page<A> {
  readonly items: ReadonlyArray<A>;
  readonly metadata?: { readonly continue?: string | undefined } | undefined;
}

/** Every item of a list, following its `continue` token page by page. */
export const allPages = Effect.fnUntraced(function* <A, E, R>(
  list: (page: { continue?: string }) => Effect.Effect<Page<A>, E, R>,
) {
  let items: ReadonlyArray<A> = [];
  let token: string | undefined;
  do {
    const page = yield* list(token === undefined ? {} : { continue: token });
    items = Arr.appendAll(items, page.items);
    const next = page.metadata?.continue;
    token = next === undefined || next === '' ? undefined : next;
  } while (token !== undefined);
  return items;
});
