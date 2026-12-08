import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { appliesTo, type Definition } from "./Secret.ts";

/** What `check` found for one definition at one stage. */
export type Status = "present" | "unset" | "missing" | "empty" | "invalid";

export interface Finding {
  readonly definition: Definition;
  readonly status: Status;
  /** For `invalid`: the rule the value breaks, with the value itself redacted. */
  readonly reason?: string;
}

export const REDACTED = "<redacted>";

/** A failure status: `unset` is an optional value that's absent, which is fine. */
export const isFailure = (finding: Finding) =>
  finding.status === "missing" || finding.status === "empty" || finding.status === "invalid";

/**
 * The first line of a parse error (the expectation, such as "Expected a valid
 * URL string"), with every occurrence of the value replaced. Effect's own
 * messages don't repeat the input, but a custom schema's might.
 */
export const describeIssue = (error: unknown, raw: string) => {
  const message =
    typeof error === "object" &&
    error !== null &&
    "cause" in error &&
    typeof error.cause === "object" &&
    error.cause !== null &&
    "message" in error.cause &&
    typeof error.cause.message === "string"
      ? error.cause.message
      : String(error);
  const [first = ""] = message.split("\n");
  const variants = [raw, JSON.stringify(raw).slice(1, -1)].filter((variant) => variant.length > 0);
  return variants.reduce((text, variant) => text.split(variant).join(REDACTED), first.trim());
};

const pad = (text: string, width: number) => text + " ".repeat(Math.max(1, width - text.length));

/** One report line. Never holds a value: an invalid value's reason is redacted. */
export const formatFinding = (finding: Finding) => {
  const { name, description, filledBy } = finding.definition;
  const reason = finding.reason === undefined ? "" : ` (${finding.reason})`;
  const filler =
    filledBy === "stack" && isFailure(finding) ? " [the stack writes it: deploy that stack]" : "";
  return `  ${pad(finding.status, 9)}${name} - ${description}${reason}${filler}`;
};

/** Check one definition against a raw value, as code reading it would see it. */
export const checkOne = Effect.fn("secrets.checkOne")(function* (
  definition: Definition,
  raw: string | undefined,
) {
  const exit = yield* Effect.exit(definition.parse(raw));
  if (Exit.isSuccess(exit)) {
    const status: Status = definition.optional && raw === undefined ? "unset" : "present";
    return { definition, status } satisfies Finding;
  }
  if (raw === undefined) return { definition, status: "missing" } satisfies Finding;
  if (raw === "") return { definition, status: "empty" } satisfies Finding;
  const error = exit.cause.reasons.find((reason) => reason._tag === "Fail");
  return {
    definition,
    status: "invalid",
    reason: describeIssue(error?._tag === "Fail" ? error.error : exit.cause, raw),
  } satisfies Finding;
});

/** Check every definition that applies to the stage against an environment. */
export const checkAll = Effect.fn("secrets.checkAll")(function* (
  definitions: ReadonlyArray<Definition>,
  env: Readonly<Record<string, string | undefined>>,
  stage: string,
) {
  const applicable = definitions.filter((definition) => appliesTo(definition, stage));
  return yield* Effect.forEach(applicable, (definition) =>
    checkOne(definition, Object.hasOwn(env, definition.name) ? env[definition.name] : undefined),
  );
});
