import { Array, Data, Option, pipe, Predicate, String } from 'effect';
import type { Markdown } from 'effect/ui/html';

import { lineOf } from './lines.ts';
import {
  addressOf,
  fileOf,
  headingsOf,
  nodesOf,
  type Page,
  type Problem,
  WIKI_DIR,
} from './pages.ts';

/**
 * Where a link in a page points: off the site, to a page of the wiki (by
 * address, with an anchor on it), or to a file of the repo outside `wiki/`
 * (relative to the repo root).
 */
export type Target = Data.TaggedEnum<{
  External: { readonly url: string };
  Page: { readonly address: string; readonly anchor: Option.Option<string> };
  RepoFile: { readonly path: string };
}>;

export const Target = Data.taggedEnum<Target>();

const isExternal = (url: string) => /^[a-z][a-z0-9+.-]*:/iu.test(url);

/** Joins `relative` onto `dir`; `undefined` when it climbs past the root. */
export const resolvePath = (dir: string, relative: string) => {
  const parts: Array<string> = String.isEmpty(dir)
    ? []
    : String.split(dir, '/');

  for (const part of String.split(relative, '/')) {
    if (part === '' || part === '.') continue;

    if (part === '..') {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else {
      parts.push(part);
    }
  }

  return Array.join(parts, '/');
};

const splitAnchor = (url: string) =>
  Option.match(String.indexOf('#')(url), {
    onNone: () => ({ path: url, anchor: Option.none<string>() }),
    onSome: (hash) => ({
      path: String.slice(0, hash)(url),
      anchor: Option.some(decodeURIComponent(String.slice(hash + 1)(url))),
    }),
  });

/**
 * Classifies a link written on `page`. Site-absolute paths (`/a/b/`) and
 * relative paths to `.md` files under `wiki/` are pages; any other relative
 * path is a repo file. `undefined` for a link that climbs out of the repo.
 */
export const targetOf = (
  page: Pick<Page, 'address' | 'path'>,
  url: string,
): Target | undefined => {
  if (isExternal(url)) return Target.External({ url });
  const { path, anchor } = splitAnchor(url);

  if (String.isEmpty(path))
    return Target.Page({ address: page.address, anchor });

  if (String.startsWith('/')(path)) {
    const address = String.endsWith('/')(path) ? path : `${path}/`;

    return Target.Page({ address, anchor });
  }

  const resolved = resolvePath(
    Array.join(Array.dropRight(String.split(fileOf(page), '/'), 1), '/'),
    path,
  );

  if (resolved === undefined) return undefined;

  return String.startsWith(`${WIKI_DIR}/`)(resolved) &&
    String.endsWith('.md')(resolved)
    ? Target.Page({
        address: addressOf(String.slice(WIKI_DIR.length + 1)(resolved)),
        anchor,
      })
    : Target.RepoFile({ path: resolved });
};

/** Every link's URL in a document, `LinkCard` and `LinkButton` hrefs included. */
export const linksOf = (document: Markdown.Document) =>
  Array.flatMap(nodesOf(document), (node): ReadonlyArray<string> => {
    if (Predicate.isTagged(node, 'Link')) return [node.url];

    const isLinkDirective =
      (Predicate.isTagged(node, 'Island') && node.name === 'LinkCard') ||
      (Predicate.isTagged(node, 'InlineIsland') && node.name === 'LinkButton');

    const href = isLinkDirective ? node.attributes.href : undefined;

    return href === undefined ? [] : [href];
  });

/**
 * Broken links: to a page that doesn't exist, an anchor its page lacks, or a
 * file outside `wiki/` git doesn't track. `tracked` is every file git tracks,
 * relative to the repo root.
 */
export const checkLinks = (
  pages: ReadonlyArray<Page>,
  tracked: ReadonlyArray<string>,
): ReadonlyArray<Problem> => {
  const byAddress = new Map(Array.map(pages, (page) => [page.address, page]));

  const anchors = new Map(
    Array.map(pages, (page) => [
      page.address,
      new Set(Array.map(headingsOf(page.document), ({ slug }) => slug)),
    ]),
  );

  const trackedFiles = new Set(tracked);

  const isTracked = (path: string) => {
    const bare = String.replace(/\/$/u, '')(path);

    return (
      trackedFiles.has(bare) ||
      Array.some(tracked, (file) => String.startsWith(`${bare}/`)(file))
    );
  };

  return Array.flatMap(pages, (page) =>
    Array.flatMap(linksOf(page.document), (url): ReadonlyArray<Problem> => {
      const at = { file: fileOf(page), line: lineOf(page.source, url) };
      const target = targetOf(page, url);

      if (target === undefined)
        return [{ ...at, message: `Link "${url}" points outside the repo.` }];

      return Target.$match(target, {
        External: (): ReadonlyArray<Problem> => [],
        RepoFile: ({ path }) =>
          isTracked(path)
            ? []
            : [
                {
                  ...at,
                  message: `Link "${url}" points to ${path}, which git does not track.`,
                },
              ],
        Page: ({ address, anchor }) => {
          if (!byAddress.has(address))
            return [
              {
                ...at,
                message: `Link "${url}" points to ${address}, which is no page.`,
              },
            ];

          return pipe(
            anchor,
            Option.filter((id) => !(anchors.get(address)?.has(id) ?? false)),
            Option.match({
              onNone: (): ReadonlyArray<Problem> => [],
              onSome: (id) => [
                {
                  ...at,
                  message: `Link "${url}" points to #${id}, which is no heading of ${address}.`,
                },
              ],
            }),
          );
        },
      });
    }),
  );
};
