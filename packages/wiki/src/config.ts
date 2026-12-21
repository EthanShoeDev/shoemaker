import { Array, Option, Record, Schema } from 'effect';
import type { View } from 'effect/ui';
import type { Html, Markdown } from 'effect/ui/html';

import { blockDirectives, inlineDirectives } from './vocabulary.ts';

/**
 * Renders a host's directive. It may return a component (`Chart.render(h,
 * ...)`), which keeps its own state; provide its Layers on the component
 * before it gets here.
 */
export type DirectiveView<A> = <Msg>(
  h: Html.H<Msg>,
  attributes: A,
  content: Markdown.InlineContent<Msg>,
  occurrence: number,
) => View.Content<Msg> | undefined;

/** One directive a host adds: its attribute schema and its view. */
export interface Directive {
  readonly attributes: Markdown.IslandDefinition;
  readonly view: DirectiveView<unknown>;
}

/** Pairs an attribute schema with a view that gets the decoded attributes. */
export const directive = <S extends Markdown.IslandDefinition>(
  attributes: S,
  view: DirectiveView<S['Type']>,
): Directive => ({
  attributes,
  // `wiki check` rejects bad attributes before a page renders, so one that
  // still fails here renders nothing, as `Markdown.islandsFor` does.
  view: (h, raw, content, occurrence) =>
    Option.match(Schema.decodeUnknownOption(attributes)(raw), {
      onNone: () => undefined,
      onSome: (decoded) => view(h, decoded, content, occurrence),
    }),
});

/**
 * What a host adds to the wiki, as the default export of
 * `wiki/wiki.config.ts`: block and inline directives of its own, phrases its
 * pages must not use on top of the wiki's, and its accent color.
 */
export interface WikiConfig {
  readonly directives?: Readonly<Record<string, Directive>>;
  readonly inlineDirectives?: Readonly<Record<string, Directive>>;
  readonly bannedPhrases?: ReadonlyArray<RegExp>;
  /** The site's accent color, a hex color such as `#7c3aed`. */
  readonly theme?: { readonly accent?: string };
}

const HEX_COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/iu;

/** Whether `color` is a hex color the theme can mix shades from. */
export const isHexColor = (color: string) => HEX_COLOR.test(color);

export const defineWiki = (config: WikiConfig) => config;

const schemas = (directives: Readonly<Record<string, Directive>> | undefined) =>
  Record.map(directives ?? {}, (directive) => directive.attributes);

/** The parser's vocabulary: the standard directives and the host's. */
export const vocabularyOf = (config: WikiConfig) => ({
  islands: { ...blockDirectives, ...schemas(config.directives) },
  inlineIslands: { ...inlineDirectives, ...schemas(config.inlineDirectives) },
});

/** Host directives that reuse a standard directive's name. */
export const clashesOf = (config: WikiConfig) => {
  const taken =
    (standard: Readonly<Record<string, unknown>>) => (name: string) =>
      Record.has(standard, name);

  return [
    ...Array.filter(
      Record.keys(config.directives ?? {}),
      taken(blockDirectives),
    ),
    ...Array.filter(
      Record.keys(config.inlineDirectives ?? {}),
      taken(inlineDirectives),
    ),
  ];
};
