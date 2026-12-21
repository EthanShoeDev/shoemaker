// The wiki in a host's Alchemy stack: `yield* Wiki({ root })`.
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import * as Output from 'alchemy/Output';
import { Array, Effect, Schema, SchemaTransformation, String } from 'effect';
import { Secret } from 'shoemaker-alchemy/secrets';

const Email = Schema.String.check(Schema.isPattern(/^[^\s@,]+@[^\s@,]+$/u));

/** `a@example.com, b@example.com`: one or more emails, comma-separated. */
const EmailList = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Array(Email).check(Schema.isMinLength(1)),
    SchemaTransformation.transform({
      decode: (text): ReadonlyArray<string> =>
        Array.filter(
          Array.map(String.split(text, ','), String.trim),
          String.isNonEmpty,
        ),
      encode: (emails: ReadonlyArray<string>) => Array.join(emails, ', '),
    }),
  ),
);

/**
 * Who may read a private wiki: emails, comma-separated. The deploy reads it
 * from the repo's secrets manager, so no email is in a tracked file.
 */
export const WikiAllowedEmails = Secret.string('WIKI_ALLOWED_EMAILS', {
  description:
    'Emails that may read the private wiki, comma-separated (a@example.com, b@example.com)',
  schema: EmailList,
});

/** The stage that holds a domain itself; every other stage a subdomain of it. */
const PROD_STAGE = 'prod';

/**
 * The hostname a stage serves a wiki `domain` at: `prod` binds the domain,
 * every other stage `<stage>.<domain>`, as `effect-ui` apps do. A hostname
 * can't hold the `_` of `dev_alice`, so it becomes `-`.
 */
export const hostnameOf = (domain: string, stage: string) =>
  stage === PROD_STAGE
    ? domain
    : `${String.replaceAll('_', '-')(stage)}.${domain}`;

export interface WikiProps {
  /** The folder that holds `wiki/`: anchor it to `alchemy.run.ts`. */
  readonly root: string;
  /**
   * `private` (the default) puts the site behind Cloudflare Access, open to
   * the emails in `WIKI_ALLOWED_EMAILS`. `public` serves anyone.
   */
  readonly visibility?: 'private' | 'public';
  /** The site's domain on `prod`; other stages get `<stage>.<domain>`. */
  readonly domain?: string;
  /**
   * The board app's URL (`Board`'s `appUrl`), so `:Thread[...]` references
   * link into it.
   */
  readonly boardAppUrl?: string | Output.Output<string | undefined>;
}

/** Where `wiki build` writes the site, relative to `root`. */
const OUT_DIR = 'dist/wiki';

/** Who Access lets through: one allow policy over the listed emails. */
export const accessOf = (emails: ReadonlyArray<string>) => ({
  policies: [
    {
      decision: 'allow' as const,
      include: Array.map(emails, (email) => ({ email })),
    },
  ],
});

/** What `Wiki` declares its `StaticSite` with. */
export interface SiteProps {
  readonly cwd: string;
  readonly command: string;
  readonly outdir: string;
  readonly assets: {
    readonly htmlHandling: 'auto-trailing-slash';
    readonly notFoundHandling: '404-page';
  };
  env?: { readonly BOARD_APP_URL: string | Output.Output<string> };
  domain?: string;
  access?: ReturnType<typeof accessOf>;
}

/**
 * The `StaticSite` props of a wiki at `stage`: it builds the site with
 * `wiki build` and serves the files, with `404.html` for an unknown path.
 */
export const sitePropsOf = (
  props: WikiProps,
  stage: string,
  emails: ReadonlyArray<string> | undefined,
) => {
  const site: SiteProps = {
    cwd: props.root,
    command: `bunx wiki build --out ${OUT_DIR}`,
    outdir: `${props.root}/${OUT_DIR}`,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
  };

  // `env` reaches the build, which links thread references with it. An app
  // with no URL yet links nothing.
  if (props.boardAppUrl !== undefined)
    site.env = {
      BOARD_APP_URL: Output.isOutput(props.boardAppUrl)
        ? Output.map(props.boardAppUrl, (url) => url ?? '')
        : props.boardAppUrl,
    };

  if (props.domain !== undefined) site.domain = hostnameOf(props.domain, stage);

  if (emails !== undefined) site.access = accessOf(emails);

  return site;
};

/**
 * The wiki's site: a Worker serving the pages `wiki build` prerenders from
 * `root`'s `wiki/`. A private wiki reads `WIKI_ALLOWED_EMAILS` before it
 * declares anything, so a deploy without it fails having created nothing.
 *
 * Alchemy keys state by logical id: `Wiki` is the site's. Never rename it.
 */
export const Wiki = Effect.fn('Wiki')(function* (props: WikiProps) {
  const emails =
    (props.visibility ?? 'private') === 'private'
      ? yield* WikiAllowedEmails
      : undefined;

  const stage = yield* Alchemy.Stage;

  const site = yield* Cloudflare.Website.StaticSite(
    'Wiki',
    sitePropsOf(props, stage, emails),
  );

  return { url: site.url };
});
