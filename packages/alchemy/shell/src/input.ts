import { UserFacingError } from "alchemy/UserFacingError";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";

export class SecretInputError extends Data.TaggedError("SecretInputError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

/** How long a pipe may stay silent before `set` gives up, so a stdin nobody writes to can't hang it. */
const FIRST_BYTE_TIMEOUT_MS = 3000;

/**
 * Read standard input to its end. Fails when nothing arrives at all within a
 * few seconds, so an agent or CI step with an idle stdin fails instead of
 * hanging.
 */
export const readPipedStdin = (
  stdin: NodeJS.ReadableStream = process.stdin,
  firstByteTimeoutMs: number = FIRST_BYTE_TIMEOUT_MS,
) =>
  Effect.callback<string, SecretInputError>((resume) => {
    const chunks: Array<Buffer> = [];
    let started = false;
    const timer = setTimeout(() => {
      if (started) return;
      cleanup();
      resume(
        Effect.fail(
          new SecretInputError({
            message: "No value arrived on standard input: pipe one in, for example `bun run secrets:set NAME < file`.",
          }),
        ),
      );
    }, firstByteTimeoutMs);
    const onData = (chunk: Buffer | string) => {
      started = true;
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    };
    const onEnd = () => {
      cleanup();
      resume(Effect.succeed(Buffer.concat(chunks).toString("utf8")));
    };
    const onError = (error: Error) => {
      cleanup();
      resume(Effect.fail(new SecretInputError({ message: `Could not read standard input: ${error.message}` })));
    };
    const cleanup = () => {
      clearTimeout(timer);
      stdin.off("data", onData);
      stdin.off("end", onEnd);
      stdin.off("error", onError);
      stdin.pause();
    };
    stdin.on("data", onData);
    stdin.on("end", onEnd);
    stdin.on("error", onError);
    stdin.resume();
    return Effect.sync(cleanup);
  });

/**
 * Prompt on a terminal without echoing what is typed. Enter finishes,
 * backspace deletes, Ctrl+C and Ctrl+D cancel.
 */
export const readHiddenLine = (
  prompt: string,
  stdin: NodeJS.ReadStream = process.stdin,
  write: (text: string) => void = (text) => {
    process.stderr.write(text);
  },
) =>
  Effect.callback<string, SecretInputError>((resume) => {
    let value = "";
    const wasRaw = stdin.isRaw === true;
    write(prompt);
    stdin.setRawMode?.(true);
    const finish = (effect: Effect.Effect<string, SecretInputError>) => {
      stdin.off("data", onData);
      stdin.setRawMode?.(wasRaw);
      stdin.pause();
      write("\n");
      resume(effect);
    };
    const onData = (chunk: Buffer | string) => {
      for (const char of typeof chunk === "string" ? chunk : chunk.toString("utf8")) {
        if (char === "\r" || char === "\n") return finish(Effect.succeed(value));
        if (char === "\u0003" || char === "\u0004") {
          return finish(Effect.fail(new SecretInputError({ message: "Cancelled; nothing was written." })));
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };
    stdin.on("data", onData);
    stdin.resume();
    return Effect.sync(() => {
      stdin.off("data", onData);
      stdin.setRawMode?.(wasRaw);
    });
  });
