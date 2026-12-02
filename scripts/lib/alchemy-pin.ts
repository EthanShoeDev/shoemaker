import {
  Array as Arr,
  Data,
  Effect,
  Option,
  Record as Rec,
  Schema,
  String as Str,
} from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';

// Every Alchemy package comes from the pkg.alchemy.run preview build of one
// alchemy `main` commit: versions.ts names the commit (`alchemyCommit`), and
// the root catalog pins the tarballs that commit's builds redirect to. A
// preview is deleted about a week after `main` moves past it, so both move to
// `main`'s head together, and only when every pinned name has a build there.

// Alchemy's previews also publish the `@distilled.cloud/*` SDKs its packages
// pin, at the same commit; shoemaker-alchemy imports one directly.
export const isAlchemyPackage = (name: string) =>
  name === 'alchemy' ||
  Str.startsWith('@alchemy.run/')(name) ||
  Str.startsWith('@distilled.cloud/')(name);

const PREVIEW_HOST = 'https://pkg.alchemy.run';

const Commits = Schema.Array(Schema.Struct({ sha: Schema.String }));

// `main`'s latest commits, newest first, short as pkg.alchemy.run takes them.
// Not every commit gets preview builds, and they appear a while after it
// lands, so the newest commit with a build for every name is the target.
export const recentMainCommits = Effect.gen(function* () {
  const response = yield* HttpClient.get(
    'https://api.github.com/repos/alchemy-run/alchemy/commits?sha=main&per_page=20',
  );
  const body = yield* response.json;
  const commits = yield* Schema.decodeUnknownEffect(Commits)(body);
  return Arr.map(commits, ({ sha }) => Str.slice(0, 7)(sha));
});

// The tarball a name's build at `commit` redirects to, if there is one.
export const resolvePreview = Effect.fnUntraced(function* (
  name: string,
  commit: string,
) {
  const response = yield* HttpClient.head(
    `${PREVIEW_HOST}/${name}/${commit}`,
  ).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
  );
  const redirected = response.status >= 300 && response.status < 400;
  return Option.map(
    Option.filter(
      Option.fromNullishOr(response.headers.location),
      (location) => redirected && location !== '',
    ),
    (location) => new URL(location, PREVIEW_HOST).href,
  );
});

export type AlchemyMove = Data.TaggedEnum<{
  Current: { readonly commit: string };
  Held: { readonly to: string; readonly missing: ReadonlyArray<string> };
  // Each pinned name's tarball at `to`.
  Move: {
    readonly to: string;
    readonly tarballs: Readonly<Record<string, string>>;
  };
}>;

export const AlchemyMove = Data.taggedEnum<AlchemyMove>();

// All or nothing: a move with any name missing would split the pins across
// two commits.
export const planMove = (
  current: string,
  head: string,
  resolved: ReadonlyArray<readonly [string, Option.Option<string>]>,
) => {
  if (head === current) return AlchemyMove.Current({ commit: current });
  const missing = Arr.map(
    Arr.filter(resolved, ([, tarball]) => Option.isNone(tarball)),
    ([name]) => name,
  );
  if (missing.length > 0) return AlchemyMove.Held({ to: head, missing });
  const tarballs: Record<string, string> = {};
  for (const [name, tarball] of resolved) {
    if (Option.isSome(tarball)) tarballs[name] = tarball.value;
  }
  return AlchemyMove.Move({ to: head, tarballs });
};

// versions.ts with the commit constant moved.
export const moveCommit = (source: string, from: string, to: string) =>
  Str.replace(
    `export const alchemyCommit = '${from}';`,
    `export const alchemyCommit = '${to}';`,
  )(source);

// The root package.json text with each Alchemy catalog pin swapped for its
// tarball at the new commit; everything else stays byte for byte.
export const moveCatalog = (
  text: string,
  catalog: Readonly<Record<string, string>>,
  tarballs: Readonly<Record<string, string>>,
) =>
  Arr.reduce(Rec.toEntries(catalog), text, (acc, [name, from]) => {
    const to = tarballs[name];
    return to === undefined || to === from
      ? acc
      : Str.replace(`"${name}": "${from}"`, `"${name}": "${to}"`)(acc);
  });
