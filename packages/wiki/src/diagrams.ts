import { renderMermaidSVG } from 'beautiful-mermaid';
import { Array, Predicate, Record, Result, String } from 'effect';
import { Xml } from 'effect/encoding';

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

const nodeOf = (element: Xml.Element): SvgNode => ({
  tag: element.name,
  attributes: element.attributes,
  // Leaves out the indentation between tags.
  children: Array.map(
    Array.filter(
      element.children,
      (child) =>
        !Predicate.isString(child) || String.isNonEmpty(String.trim(child)),
    ),
    (child) => (Predicate.isString(child) ? child : nodeOf(child)),
  ),
});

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
      `The diagram doesn't render: ${Predicate.isError(error) ? error.message : globalThis.String(error)} ${SUPPORTED}`,
  });

  return Result.flatMap(rendered, (svg) =>
    Xml.parse(svg).pipe(
      Result.mapBoth({
        onFailure: () => 'The diagram rendered SVG that does not parse.',
        onSuccess: (root) => scoped(nodeOf(root), prefix),
      }),
    ),
  );
};
