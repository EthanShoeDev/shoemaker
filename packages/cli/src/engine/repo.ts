import type { Effect, PlatformError } from 'effect';

// Read-only view of a repo on disk, shared by doctor checks, adopt inference
// and repo checks. `makeRepo` (engine/repo-live.ts) implements it over
// FileSystem; tests use `makeMemoryRepo` (engine/repo-memory.ts).
export interface Repo {
  // Absolute root path.
  readonly root: string;
  // The root folder's name. Split from `root` by Path, never on `/`: a
  // Windows root uses backslashes.
  readonly name: string;
  // Repo-relative POSIX path -> contents, or undefined when missing.
  readonly read: (
    path: string,
  ) => Effect.Effect<string | undefined, PlatformError.PlatformError>;
  readonly exists: (
    path: string,
  ) => Effect.Effect<boolean, PlatformError.PlatformError>;
  // Repo-relative matches, excluding node_modules, .git, dist, .turbo,
  // .external, and in a git repo anything gitignored.
  readonly glob: (
    pattern: string,
  ) => Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError>;
}

// A write planned by a `--fix` repo check. `content: undefined`
// deletes the file.
export interface FileChange {
  readonly path: string;
  readonly content: string | undefined;
}
