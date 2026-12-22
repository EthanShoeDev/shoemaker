import { Array, Order, String } from 'effect';

export interface Changelog {
  readonly name: string;
  /** The CHANGELOG.md's path from the repo root. */
  readonly file: string;
  readonly text: string;
}

const NEWEST = /^## (\S+)\n[\s\S]*?(?=^## |(?![\s\S]))/mu;

// A top-level list item, up to the next line that starts in the first column.
const ITEM = /^- .*(?:\n(?:[ \t].*)?)*/gmu;

// `- [commit](...) Thanks [@author](...)! - `, as changelog-github writes it.
const CREDIT = /^- (?:\[.*?! - )?/u;

const newestOf = (text: string) => {
  const match = NEWEST.exec(text);

  return match === null
    ? undefined
    : { version: match[1] ?? '', section: match[0] };
};

const pointer = (
  item: string,
  owner: Changelog,
  version: string,
  repo: string,
) => {
  const credit = CREDIT.exec(item)?.[0] ?? '- ';

  const [paragraph] = String.split(
    String.slice(credit.length)(item),
    /\n\s*\n/u,
  );

  const line = String.replaceAll(/\s*\n\s*/gu, ' ')(paragraph);
  const summary = /^.*?[.!?](?=\s|$)/u.exec(line)?.[0] ?? line;
  const anchor = String.replaceAll('.', '')(version);

  return `${credit}${summary}\n  Full notes: [${owner.name}@${version}](https://github.com/${repo}/blob/main/${owner.file}#${anchor}).`;
};

/**
 * Changesets copies a changeset's whole text into the changelog of every
 * package it lists, and from there into the version pull request and each
 * GitHub release. Keeps it once, in `primary`'s changelog or else the first by
 * name, and leaves the summary and a link in the others. Takes the changelogs
 * this release changed; only their newest section is read.
 */
export const shareLongNotes = (
  changelogs: ReadonlyArray<Changelog>,
  { primary, repo }: { readonly primary: string; readonly repo: string },
) => {
  const ordered = Array.sort(
    changelogs,
    Order.mapInput(
      Order.String,
      ({ name }: Changelog) => `${name === primary ? 0 : 1}${name}`,
    ),
  );

  const owners = new Map<string, { log: Changelog; version: string }>();

  return Array.map(ordered, (log) => {
    const newest = newestOf(log.text);

    if (newest === undefined) return log;
    let section = newest.section;

    for (const [match] of String.matchAll(ITEM)(newest.section)) {
      const item = String.trimEnd(match);
      const owner = owners.get(item);

      if (owner === undefined) {
        owners.set(item, { log, version: newest.version });
        continue;
      }

      const short = pointer(item, owner.log, owner.version, repo);

      if (short.length < item.length) {
        section = Array.join(String.split(section, item), short);
      }
    }

    return {
      ...log,
      text: Array.join(String.split(log.text, newest.section), section),
    };
  });
};
