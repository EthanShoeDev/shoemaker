import { Array as Arr, Glob } from 'effect';

// FileSystem.glob's syntax, dotfiles included. Experimental in Effect, so this
// is the one place that uses it.
export const matchesAny = (path: string, globs: ReadonlyArray<string>) =>
  Arr.some(globs, (glob) => Glob.match(Glob.make(glob, { dot: true }), path));
