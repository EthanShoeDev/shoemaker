import { renderMermaidSVG } from 'beautiful-mermaid';
import { Array, Option, Predicate, Record, Result, String } from 'effect';

const SUPPORTED =
  'A diagram is a flowchart (`flowchart` or `graph`), `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram` or `xychart-beta`.';

/** An SVG element as data: what a page module carries for a diagram. */
export interface SvgNode {
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: ReadonlyArray<SvgNode | string>;
}

/**
 * The colors a diagram is drawn in: CSS variables the site sets per theme,
 * so one rendering serves light and dark.
 */
const COLORS = {
  bg: 'var(--diagram-bg)',
  fg: 'var(--diagram-fg)',
  line: 'var(--diagram-line)',
  accent: 'var(--diagram-accent)',
  muted: 'var(--diagram-muted)',
  surface: 'var(--diagram-surface)',
  border: 'var(--diagram-border)',
  transparent: true,
};

const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

const ENTITY = /^&(?:#x(?<hex>[\da-f]+)|#(?<decimal>\d+)|(?<name>[a-z]+));$/iu;

const decode = (text: string) =>
  Array.join(
    Array.map(
      String.split(/(&(?:#x[\da-f]+|#\d+|[a-z]+);)/iu)(text),
      (piece) => {
        const groups = ENTITY.exec(piece)?.groups;

        if (groups === undefined) return piece;

        if (groups.hex !== undefined)
          return globalThis.String.fromCodePoint(
            Number.parseInt(groups.hex, 16),
          );

        if (groups.decimal !== undefined)
          return globalThis.String.fromCodePoint(Number(groups.decimal));

        return ENTITIES.get(groups.name ?? '') ?? piece;
      },
    ),
    '',
  );

/**
 * One piece of SVG text: a comment, a declaration, a tag, the text between
 * tags, or a `<` that starts none of them.
 */
const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(?<closing>\/?)(?<tag>[A-Za-z][\w:-]*)(?<attributes>(?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?<selfClosing>\/?)>|(?<text>[^<]+)|(?<stray><)/gu;

const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

/** An element whose closing tag hasn't come yet. */
interface OpenElement {
  readonly tag: string;
  readonly children: Array<SvgNode | string>;
}

/** The SVG text beautiful-mermaid writes, as a tree. */
const parseSvg = (svg: string): Option.Option<SvgNode> => {
  const root: OpenElement = { tag: '', children: [] };
  const stack: Array<OpenElement> = [];
  const top = () => Array.last(stack).pipe(Option.getOrElse(() => root));

  for (const { groups = {} } of String.matchAll(TOKEN)(svg)) {
    const { closing, tag, attributes: attributeText = '', text } = groups;

    if (groups.stray !== undefined) return Option.none();

    if (text !== undefined) {
      if (String.isNonEmpty(String.trim(text)))
        top().children.push(decode(text));
      continue;
    }

    if (tag === undefined) continue;

    if (closing === '/') {
      if (stack.pop()?.tag !== tag) return Option.none();
      continue;
    }

    const attributes = Record.fromEntries(
      Array.map(
        globalThis.Array.from(String.matchAll(ATTRIBUTE)(attributeText)),
        ([, name = '', double, single]) =>
          [name, decode(double ?? single ?? '')] as const,
      ),
    );

    const children: Array<SvgNode | string> = [];

    top().children.push({ tag, attributes, children });

    if (groups.selfClosing !== '/') stack.push({ tag, children });
  }

  const [first] = root.children;

  return stack.length === 0 && first !== undefined && !Predicate.isString(first)
    ? Option.some(first)
    : Option.none();
};

const prefixRefs = (prefix: string) =>
  String.replaceAll(/url\(#([\w-]+)\)/gu, `url(#${prefix}-$1)`);

/**
 * Gives every id a per-diagram prefix, so two diagrams on a page keep their
 * own markers, and drops the web-font import, so a page loads nothing from
 * outside the site.
 */
const scoped = (node: SvgNode, prefix: string): SvgNode => ({
  tag: node.tag,
  attributes: Record.map(node.attributes, (value, name) => {
    if (name === 'id') return `${prefix}-${value}`;

    if (
      (name === 'href' || name === 'xlink:href') &&
      String.startsWith('#')(value)
    )
      return `#${prefix}-${String.slice(1)(value)}`;

    return prefixRefs(prefix)(value);
  }),
  children: Array.map(node.children, (child) => {
    if (!Predicate.isString(child)) return scoped(child, prefix);

    if (node.tag !== 'style') return child;

    return prefixRefs(prefix)(
      String.replaceAll(/@import\s+url\([^)]*\)[^;]*;\s*/gu, '')(child),
    );
  }),
});

/**
 * A ```` ```mermaid ```` fence's diagram as an SVG tree, its ids prefixed
 * with `prefix`, or why it doesn't render.
 */
export const diagramOf = (source: string, prefix: string) => {
  const rendered = Result.try({
    try: () => renderMermaidSVG(source, COLORS),
    catch: (error) =>
      `The diagram doesn't render: ${error instanceof Error ? error.message : globalThis.String(error)} ${SUPPORTED}`,
  });

  return Result.flatMap(rendered, (svg) =>
    Option.match(parseSvg(svg), {
      onNone: () =>
        Result.fail('The diagram rendered SVG that does not parse.'),
      onSome: (tree) => Result.succeed(scoped(tree, prefix)),
    }),
  );
};
