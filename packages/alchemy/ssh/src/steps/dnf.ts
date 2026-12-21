import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Str from 'effect/String';

import { quote } from '../internal/quote.ts';
import {
  applied,
  converged,
  diverged,
  execute,
  type Step,
  type StepPolicy,
} from '../recipe.ts';
import { clientExec, runOrFail, succeeded } from './internal.ts';

export interface DnfInput {
  /** Exact package names; versions, groups and paths are not supported. */
  packages: string | ReadonlyArray<string>;
  /** @default "present" */
  state?: 'present' | 'absent' | 'latest' | undefined;
  notify?: ReadonlyArray<string> | undefined;
  policy?: StepPolicy | undefined;
}

export interface DnfOutput {
  /** Installed `version-release` per package; absent packages are omitted. */
  installed: Record<string, string>;
}

/** `rpm -q --qf '%{NAME}\t%{VERSION}-%{RELEASE}\n'` into installed versions. */
export const parseRpmQuery = (stdout: string) => {
  const installed: Record<string, string> = {};

  for (const line of Str.split(stdout, '\n')) {
    const [pkg, version] = Str.split(line, '\t');

    if (pkg !== '' && version !== undefined && version !== '') {
      installed[pkg] = version;
    }
  }

  return installed;
};

/** Package names in `dnf check-update` output, without their `.arch`. */
export const parseCheckUpdate = (stdout: string) =>
  Arr.map(
    Arr.filter(
      Arr.map(Str.split(stdout, '\n'), (line) =>
        Str.split(Str.trim(line), /\s+/),
      ),
      (columns) => columns.length === 3,
    ),
    ([nameArch]) =>
      Str.slice(
        nameArch,
        0,
        Option.getOrElse(Str.lastIndexOf(nameArch, '.'), () => -1),
      ),
  );

export const makeDnfStep = (input: DnfInput): Step<DnfOutput> => {
  const packages = Predicate.isString(input.packages)
    ? [input.packages]
    : [...input.packages];

  const step = { kind: 'dnf', name: Arr.join(packages, ' ') };
  const state = input.state ?? 'present';
  const names = Arr.join(Arr.map(packages, quote), ' ');

  const query = Effect.map(
    runOrFail(
      step,
      `rpm -q --qf '%{NAME}\\t%{VERSION}-%{RELEASE}\\n' ${names} 2>/dev/null; true`,
    ),
    (result) => parseRpmQuery(result.stdout),
  );

  return {
    ...step,
    notify: input.notify,
    policy: input.policy,
    check: Effect.gen(function* () {
      const installed = yield* query;

      if (state === 'absent') {
        const present = Arr.filter(packages, (pkg) => pkg in installed);

        return present.length === 0
          ? converged({ installed })
          : diverged({ present }, { absent: present });
      }

      const missing = Arr.filter(packages, (pkg) => !(pkg in installed));

      if (missing.length > 0) {
        return diverged({ missing }, { installed: packages });
      }

      if (state === 'latest') {
        const run = yield* clientExec;
        const command = `dnf -q check-update ${names}`;
        const result = yield* run(command);

        // Exit 100 means updates are available; anything else non-zero failed.
        if (result.code === 100) {
          return diverged(
            { outdated: parseCheckUpdate(result.stdout) },
            { latest: packages },
          );
        }

        yield* succeeded(step, command, result);
      }

      return converged({ installed });
    }),
    apply: Effect.gen(function* () {
      // `dnf install` also upgrades a package that is already installed, so
      // `present` names only the missing ones.
      const installed = yield* query;

      const missing = Arr.join(
        Arr.map(
          Arr.filter(packages, (pkg) => !(pkg in installed)),
          quote,
        ),
        ' ',
      );

      const commands = {
        absent: `dnf -y -q remove ${names}`,
        latest: `dnf -y -q install ${names} && dnf -y -q upgrade ${names}`,
        present: `dnf -y -q install ${missing}`,
      };

      yield* runOrFail(step, commands[state], { sudo: true });

      return applied({ installed: yield* query });
    }),
  };
};

/** Fedora/RHEL packages. */
export const dnf = (input: DnfInput) => execute(makeDnfStep(input));
