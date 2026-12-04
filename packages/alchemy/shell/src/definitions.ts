import { UserFacingError } from "alchemy/UserFacingError";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { checkAll, isFailure, type Finding } from "../../secrets/src/Check.ts";
import {
  appliesTo,
  type Collection,
  type Definition,
  type Store,
} from "../../secrets/src/Secret.ts";
import { secretsServices, type LoadedStackSecrets } from "./load.ts";

export class SecretDefinitionsError extends Data.TaggedError("SecretDefinitionsError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

const fail = (message: string) => Effect.fail(new SecretDefinitionsError({ message }));

/** Two definitions of one name make every check ambiguous, so nothing runs. */
export const rejectDuplicates = (collection: Collection<unknown>) =>
  collection.duplicates.length === 0
    ? Effect.void
    : fail(
        `Secrets defined more than once: ${collection.duplicates
          .map(({ name, exports }) => `${name} (exports ${exports.join(" and ")})`)
          .join(", ")}. Keep one definition of each name.`,
      );

/** The entrypoint's collection, or a message saying how to add one. */
export const requireDefinitions = Effect.fn("alchemyShell.requireDefinitions")(function* (
  secrets: LoadedStackSecrets,
  entrypoint: string,
) {
  const collection = secrets.definitions;
  if (collection === undefined) {
    return yield* fail(
      `${entrypoint} defines no secrets. Export them from it: export const secretDefinitions = Secret.all([...], { store }) (shoemaker-alchemy/secrets).`,
    );
  }
  yield* rejectDuplicates(collection);
  return collection;
});

/**
 * The values the stack's sources gave: what `check` proves the backend holds.
 * The shell counts only where the stack's list places it.
 */
export const sourcedValues = (secrets: LoadedStackSecrets) =>
  secrets.shellIsSource === true ? secrets.env : secrets.loaded;

const pad = (text: string, width: number) => text + " ".repeat(Math.max(1, width - text.length));

/** One report line. Never holds a value: an invalid value's reason is redacted. */
export const formatFinding = (finding: Finding) => {
  const { name, description, filledBy } = finding.definition;
  const reason = finding.reason === undefined ? "" : ` (${finding.reason})`;
  const filler =
    filledBy === "stack" && isFailure(finding) ? " [the stack writes it: deploy that stack]" : "";
  return `  ${pad(finding.status, 9)}${name} - ${description}${reason}${filler}`;
};

/** Names the stage loaded that no definition names, for `check` to note. */
export const undefinedNames = (collection: Collection<unknown>, values: Readonly<Record<string, string>>) => {
  const defined = new Set(collection.definitions.map((definition) => definition.name));
  return Object.keys(values)
    .filter((name) => !defined.has(name) && name !== "ALCHEMY_STAGE" && name !== "ALCHEMY_PROFILE")
    .sort();
};

/** Check the collection's definitions (or just `names`) against an environment. */
export const checkDefinitions = Effect.fn("alchemyShell.checkDefinitions")(function* (
  collection: Collection<unknown>,
  values: Readonly<Record<string, string>>,
  stage: string,
  names?: ReadonlyArray<string>,
) {
  const definitions =
    names === undefined
      ? collection.definitions
      : collection.definitions.filter((definition) => names.includes(definition.name));
  const findings = yield* checkAll(definitions, values, stage);
  return { findings, failures: findings.filter(isFailure) };
});

/** A store's effect, run against the same services loading used. */
export const withStoreServices = <A, E>(secrets: LoadedStackSecrets, effect: Effect.Effect<A, E, unknown>) =>
  // SAFETY: a store's requirements are the secrets services plus the
  // Alchemist services `runCli` runs under; `Store<R>` can't name them
  // without the secrets entry importing alchemy.
  effect.pipe(
    Effect.provide(secretsServices(secrets.stackName ?? "", secrets.stage, secrets.profile)),
  ) as Effect.Effect<A, E, never>;

/** The report `check` and the pre-check print. */
export const formatReport = (
  stage: string,
  target: string | undefined,
  findings: ReadonlyArray<Finding>,
  extra: ReadonlyArray<string> = [],
) => {
  const header = target === undefined ? `Secrets for stage ${stage}:` : `Secrets for stage ${stage} (${target}):`;
  const failed = findings.filter(isFailure).length;
  const summary =
    failed === 0
      ? `All ${findings.length} defined values for stage ${stage} are present.`
      : `${failed} of ${findings.length} defined values for stage ${stage} are missing, empty or invalid.`;
  return [header, ...findings.map(formatFinding), ...extra, summary].join("\n") + "\n";
};

export const storeTarget = (secrets: LoadedStackSecrets, store: Store<unknown> | undefined) =>
  store === undefined
    ? Effect.succeed(undefined)
    : withStoreServices(secrets, store.target(secrets.stage)).pipe(
        Effect.map((target): string | undefined => target),
        Effect.orElseSucceed(() => undefined),
      );

/** Strip one trailing newline, as files and clipboard pastes end in one. */
export const trimTrailingNewline = (value: string) =>
  value.endsWith("\r\n") ? value.slice(0, -2) : value.endsWith("\n") ? value.slice(0, -1) : value;

export interface SetOptions {
  readonly name: string;
  readonly value: string;
  readonly replace: boolean;
}

/**
 * Validate a value a person holds against its definition, then write it to
 * the collection's store. Logs where it wrote, never the value.
 */
export const setSecret = Effect.fn("alchemyShell.setSecret")(function* (
  secrets: LoadedStackSecrets,
  collection: Collection<unknown>,
  options: SetOptions,
) {
  const { stage } = secrets;
  const definition: Definition | undefined = collection.definitions.find(
    (candidate) => candidate.name === options.name,
  );
  if (definition === undefined) {
    return yield* fail(
      `${options.name} has no definition. Define it with Secret.redacted or Secret.string in a module secretDefinitions collects, then set it.`,
    );
  }
  if (definition.filledBy === "stack") {
    return yield* fail(
      `The stack writes ${options.name} (filledBy: 'stack'); deploy that stack instead of setting it by hand.`,
    );
  }
  if (!appliesTo(definition, stage)) {
    return yield* fail(
      `${options.name} is defined for stage ${(definition.stages ?? []).join(", ")} only, not ${stage}. Pass --stage.`,
    );
  }
  const store = collection.store;
  if (store === undefined) {
    return yield* fail(
      "secretDefinitions names no store to write to: pass { store } to Secret.all in the stack entrypoint.",
    );
  }
  if (options.value === "") {
    return yield* fail(`No value given for ${options.name}: pipe it on standard input.`);
  }
  const [finding] = yield* checkAll([definition], { [options.name]: options.value }, stage);
  if (finding !== undefined && isFailure(finding)) {
    return yield* fail(
      `The value for ${options.name} is ${finding.status}${finding.reason === undefined ? "" : `: ${finding.reason}`}. Nothing was written.`,
    );
  }
  const target = yield* withStoreServices(secrets, store.target(stage));
  if (!options.replace && (yield* withStoreServices(secrets, store.exists(options.name, stage)))) {
    return yield* fail(
      `${options.name} already has a value in ${target}. Pass --replace to overwrite it.`,
    );
  }
  yield* withStoreServices(
    secrets,
    store.write({
      name: options.name,
      value: Redacted.make(options.value),
      comment: definition.description,
      stage,
    }),
  );
  yield* Effect.logInfo(`Wrote ${options.name} to ${target}`);
});

