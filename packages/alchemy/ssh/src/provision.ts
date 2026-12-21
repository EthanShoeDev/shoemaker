import { hashDirectory, type MemoOptions } from 'alchemy/Command/Memo';
import { havePropsChanged, isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import { UserFacingError } from 'alchemy/UserFacingError';
import { initialCwd } from 'alchemy/Util/Node';
import { collectRedactedSecrets } from 'alchemy/Util/Redaction';
import * as Arr from 'effect/Array';
import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Path from 'effect/Path';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

import { connect, waitForSsh, type HostKeyPolicy } from './client.ts';
import { run } from './internal/run.ts';
import {
  isRecipe,
  type Mode,
  type Recipe,
  type StepReport,
  type VarsSchema,
} from './recipe.ts';

/** A single value in a recipe's `vars`: JSON's scalars, or a secret. */
export type VarScalar =
  | string
  | number
  | boolean
  | null
  | undefined
  | Redacted.Redacted;

/**
 * A value in a recipe's `vars`, before its schema decodes it: a scalar, or a
 * list or record of values, to any depth.
 */
export type VarValue = VarScalar | VarList | VarRecord;

// Interfaces, not aliases: alchemy's Input<> maps a recursive alias until
// TypeScript gives up (TS2589), and stops at an interface.
/** A list in a recipe's `vars`. */
export interface VarList extends ReadonlyArray<VarValue> {
  readonly [index: number]: VarValue;
}

/** A record in a recipe's `vars`. */
export interface VarRecord {
  readonly [key: string]: VarValue;
}

export interface ProvisionProps {
  /** Address of the host, typically another resource's output. */
  host: string;
  /** SSH user. */
  user: string;
  /** @default 22 */
  port?: number | undefined;
  /**
   * A private key `ssh` reads, or `Alchemy.KeyPair`'s `privateKey` as it is.
   * When omitted, `ssh` falls back to the agent and the default identities.
   */
  privateKey?: Redacted.Redacted | undefined;
  /** @default "accept-new" */
  hostKeyPolicy?: HostKeyPolicy | undefined;
  /**
   * Not in #1862: the login password, for hosts whose sudo always asks.
   * @see ConnectOptions.sudoPassword
   */
  sudoPassword?: Redacted.Redacted | undefined;
  /** Reuse one `ControlMaster` session across commands. @default false */
  multiplex?: boolean | undefined;
  /** The recipe to converge the host to, made with `Ssh.make`. */
  recipe: Recipe<VarsSchema>;
  /**
   * The recipe's inputs, decoded by its `vars` schema. Outputs of other
   * resources resolve before the recipe runs, a changed value re-runs it, and
   * `Redacted` values are kept out of logs, errors and state.
   */
  vars: Readonly<Record<string, VarValue>>;
  /**
   * Which files decide whether the recipe re-runs, relative to the recipe
   * module's directory. By default every non-gitignored file there is hashed.
   * `false` runs the recipe on every deploy, as `Command.Exec`'s `memo`.
   *
   * @see {@link MemoOptions}
   */
  memo?: MemoOptions | boolean | undefined;
  /**
   * How long to wait for the SSH server before each run.
   * @default "5 minutes"
   */
  readyTimeout?: Duration.Input | undefined;
}

export type Provision = Resource<
  'Ssh.Provision',
  ProvisionProps,
  {
    /** The recipe's name and module path, relative to the working directory. */
    recipe: { name: string; path: string };
    /** Content hash of the recipe's directory when it last ran; none with `memo: false`. */
    hash: string | undefined;
    /** Steps a dry run found diverged, as `kind[name]`. Empty after an apply. */
    pending: string[];
  }
>;

/**
 * Converges a host reachable over SSH to a recipe: an ordered list of
 * idempotent steps (packages, files, services, commands), each with a
 * read-only `check` and an `apply`.
 *
 * The recipe's directory is content-hashed like `Command.Exec`'s memo, so a
 * deploy with an unchanged recipe and vars never opens a session. `read` runs
 * the recipe as a dry run and reports the steps that diverged, so
 * `alchemy drift` detects changes made on the host and reconciles them.
 * `delete` leaves the host alone; its own resource owns its lifetime.
 *
 * ### Provisioning a Server
 * **Example:** Provision a Hetzner Server
 * ```typescript
 * import { Web } from "./web/recipe.ts";
 *
 * const server = yield* Hetzner.Server("web", {
 *   serverType: "cpx12",
 *   image: "ubuntu-24.04",
 * });
 *
 * yield* Ssh.Provision("web-recipe", {
 *   host: server.ipv4.as<string>(),
 *   user: "root",
 *   privateKey: server.privateKey,
 *   recipe: Web,
 *   vars: {
 *     domain: "example.com",
 *     apiToken: Config.Redacted("API_TOKEN"),
 *   },
 * });
 * ```
 *
 * ### Writing a Recipe
 * **Example:** Install and configure nginx
 * ```typescript
 * // infra/web/recipe.ts
 * import * as Ssh from "alchemy/Ssh";
 * import * as Effect from "effect/Effect";
 * import * as Redacted from "effect/Redacted";
 * import * as Schema from "effect/Schema";
 *
 * export const Web = Ssh.make({
 *   main: import.meta.url,
 *   name: "web",
 *   vars: Schema.Struct({
 *     domain: Schema.String,
 *     apiToken: Schema.Redacted(Schema.String),
 *   }),
 *   handlers: {
 *     reloadNginx: Ssh.Steps.service({ name: "nginx", state: "reloaded" }),
 *   },
 *   run: (vars) =>
 *     Effect.gen(function* () {
 *       yield* Ssh.Steps.package({ packages: ["nginx"], update: true });
 *       yield* Ssh.Steps.file({
 *         path: "/etc/nginx/conf.d/site.conf",
 *         content: `server { server_name ${vars.domain}; }\n`,
 *         mode: "0644",
 *         sudo: true,
 *         notify: ["reloadNginx"],
 *       });
 *       yield* Ssh.Steps.file({
 *         path: "/etc/app/token",
 *         content: Redacted.value(vars.apiToken),
 *         mode: "0600",
 *         sudo: true,
 *       });
 *       yield* Ssh.Steps.service({
 *         name: "nginx",
 *         enabled: true,
 *         state: "started",
 *       });
 *     }),
 * });
 * ```
 *
 * ### Re-running on Shared Code
 * **Example:** Hash files outside the recipe's directory
 * ```typescript
 * yield* Ssh.Provision("web-recipe", {
 *   host: server.ipv4.as<string>(),
 *   user: "root",
 *   recipe: Web,
 *   vars: {},
 *   memo: { include: ["**\/*", "../shared/**"] },
 * });
 * ```
 *
 * @resource
 */
export const Provision = Resource<Provision>('Ssh.Provision');

/**
 * How a recipe is loaded again from the module the last deploy recorded,
 * since `alchemy drift` runs without the stack program. A test can swap it,
 * as Alchemy's `StackModuleLoader` is swapped.
 */
export interface RecipeLoader {
  /** Resolves to the module's namespace object. */
  readonly import: (url: string) => Promise<object>;
}

export const RecipeLoader = Context.Reference<RecipeLoader>(
  'shoemaker-alchemy/ssh/src/provision/RecipeLoader',
  {
    // dynamic-import -- the recipe module is only known at run time, from the path the last deploy recorded
    defaultValue: () => ({ import: (url) => import(url) }),
  },
);

/** The recipe could not be loaded again from its module. */
export class RecipeNotFound extends Schema.TaggedError<
  RecipeNotFound,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/provision/RecipeNotFound', {
  message: Schema.String,
  path: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's provider API: matches every package, and can take options later
export const ProvisionProvider = () =>
  Provider.effect(
    Provision,
    Effect.gen(function* () {
      const path = yield* Path.Path;

      /** Where the recipe lives, relative to the working directory. */
      const locate = Effect.fn(function* (recipe: Recipe<VarsSchema>) {
        const file = yield* path.fromFileUrl(new URL(recipe.main));

        return { name: recipe.name, path: path.relative(initialCwd, file) };
      });

      const hashOf = (
        location: { path: string },
        memo: ProvisionProps['memo'],
      ) =>
        memo === false
          ? Effect.undefined
          : hashDirectory({
              cwd: path.dirname(path.resolve(initialCwd, location.path)),
              memo: memo === true || memo === undefined ? {} : memo,
            });

      const load = Effect.fn(function* (location: {
        name: string;
        path: string;
      }) {
        const file = path.resolve(initialCwd, location.path);
        const url = yield* path.toFileUrl(file);
        const loader = yield* RecipeLoader;

        const module = yield* Effect.tryPromise({
          try: () => loader.import(url.href),
          catch: (cause) =>
            RecipeNotFound.make({
              message: `Failed to import the recipe module "${file}": ${String(cause)}`,
              path: file,
            }),
        });

        const recipe = Arr.findFirst(
          Predicate.isObject(module) ? Rec.values(module) : [],
          (value): value is Recipe<VarsSchema> =>
            isRecipe(value) && value.name === location.name,
        );

        if (Option.isNone(recipe)) {
          return yield* RecipeNotFound.make({
            message: `The module "${file}" does not export a recipe named "${location.name}".`,
            path: file,
          });
        }

        return recipe.value;
      });

      // Props from state carry no recipe (it is code, not state), so drift
      // loads it again from where the last deploy recorded it.
      const resolveRecipe = (
        recipe: Recipe<VarsSchema> | undefined,
        output: Provision['Attributes'] | undefined,
      ) =>
        isRecipe(recipe)
          ? Effect.succeed(recipe)
          : output
            ? load(output.recipe)
            : Effect.fail(
                RecipeNotFound.make({
                  message: 'No recipe to run: none in props and none recorded.',
                  path: '',
                }),
              );

      const provision = Effect.fn(function* (
        props: ProvisionProps,
        recipe: Recipe<VarsSchema>,
        mode: Mode,
        note?: (line: string) => Effect.Effect<void>,
      ) {
        const client = yield* connect({
          host: props.host,
          user: props.user,
          port: props.port,
          privateKey: props.privateKey,
          hostKeyPolicy: props.hostKeyPolicy,
          sudoPassword: props.sudoPassword,
          multiplex: props.multiplex,
          secrets: Arr.map(collectRedactedSecrets(props.vars), (secret) =>
            Redacted.make(secret),
          ),
        });

        if (mode === 'apply') {
          yield* waitForSsh(client, {
            timeout: props.readyTimeout ?? '5 minutes',
          });
        } else {
          yield* client.ping;
        }

        return yield* run(recipe, {
          client,
          mode,
          vars: props.vars,
          onReport:
            note &&
            ((report: StepReport) =>
              note(
                `${report.kind}[${report.name}] ${report.status} (${report.durationMs}ms)`,
              )),
        });
      });

      return {
        list: () => Effect.succeed([]),
        diff: Effect.fn(function* ({ olds, news, output }) {
          if (!output || !isResolved(news)) return undefined;

          if (news.memo === false || output.hash === undefined)
            return { action: 'update' };

          if (havePropsChanged(olds, news)) return { action: 'update' };
          const location = yield* locate(news.recipe);

          if (
            location.name !== output.recipe.name ||
            location.path !== output.recipe.path
          ) {
            return { action: 'update' };
          }

          const hash = yield* hashOf(location, news.memo);

          return { action: hash === output.hash ? 'noop' : 'update' };
        }),
        // A dry run: `pending` lists what an apply would change, which
        // `alchemy drift` compares with the stored `[]` and repairs.
        read: Effect.fn(function* ({ olds, output }) {
          if (!output) return undefined;
          // A recipe that can't be loaded or a host that can't be reached
          // fails this row's check; drift reports it and checks the rest.
          // Returning nothing would read as a deleted host and recreate it.
          const recipe = yield* resolveRecipe(olds.recipe, output);

          const summary = yield* provision(olds, recipe, 'check').pipe(
            Effect.scoped,
          );

          return { ...output, pending: [...summary.pending] };
        }),
        reconcile: Effect.fn(function* ({ news, output, session }) {
          const recipe = yield* resolveRecipe(news.recipe, output);

          const summary = yield* provision(news, recipe, 'apply', (line) =>
            session.note(line, { kind: 'output' }),
          ).pipe(Effect.scoped);

          yield* session.note(`${summary.ok} ok, ${summary.changed} changed`);
          const location = yield* locate(recipe);

          return {
            recipe: location,
            hash: yield* hashOf(location, news.memo),
            pending: [...summary.pending],
          };
        }),
        // The host's own resource owns its lifetime.
        delete: () => Effect.void,
        // Nothing to tear down, so `alchemy unsafe nuke` passes it by.
        nuke: { skip: true },
      };
    }),
  );
