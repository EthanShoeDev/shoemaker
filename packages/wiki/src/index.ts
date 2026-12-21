// The wiki's page format and checks: what a host's `wiki/wiki.config.ts`, a
// script or a test imports.
export { CATALOG_FILE, catalogOf } from './catalog.ts';

export {
  defineWiki,
  directive,
  type Directive,
  type DirectiveView,
  type WikiConfig,
} from './config.ts';

export { Frontmatter, sourcesOf } from './frontmatter.ts';

export { Git, GitError, layerGit } from './git.ts';

export {
  addressOf,
  headingsOf,
  navigationOf,
  type NavGroup,
  type Page,
  type Problem,
  WIKI_DIR,
} from './pages.ts';

export { DEFAULT_BANNED_PHRASES } from './prose.ts';

export { markersByState, type Marker } from './status.ts';

export {
  blockDirectives,
  inlineDirectives,
  type State,
  STATES,
  THREAD_ID_MAX,
} from './vocabulary.ts';

export {
  checkWiki,
  CONFIG_FILE,
  formatProblem,
  loadWiki,
  WikiConfigError,
} from './wiki.ts';
