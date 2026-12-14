import * as CommandLine from "effect/process/CommandLine";
import type * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";

/**
 * One word for the remote POSIX shell, by `CommandLine.quote`. A NUL byte is
 * a defect: no shell word can carry one, and what is quoted here is a path, a
 * name or a declared input, never file data, which travels over stdin.
 */
export const quote = (word: string | Redacted.Redacted<string>) =>
  Result.getOrThrow(CommandLine.quote(word));
