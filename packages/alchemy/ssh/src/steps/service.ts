import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Rec from 'effect/Record';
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
import { runOrFail } from './internal.ts';

export interface ServiceInput {
  /** The systemd unit, e.g. `nginx` or `nginx.service`. */
  name: string;
  enabled?: boolean | undefined;
  /** `restarted` and `reloaded` always act; use them from a handler. */
  state?: 'started' | 'stopped' | 'restarted' | 'reloaded' | undefined;
  /** Run `systemctl daemon-reload` when a unit file changed on disk. */
  daemonReload?: boolean | undefined;
  notify?: ReadonlyArray<string> | undefined;
  policy?: StepPolicy | undefined;
}

export interface ServiceOutput {
  activeState: string;
  unitFileState: string;
}

// Only these can be flipped with `systemctl enable`/`disable`; any other
// state (`static`, `indirect`, `generated`, …) is left as it is.
const TOGGLEABLE = new Set(['enabled', 'disabled']);

const isActive = (state: string) =>
  state === 'active' || state === 'activating';

/** `systemctl show -p …` output (`Key=value` lines) as a record. */
export const parseSystemctlShow = (stdout: string): Record<string, string> =>
  Rec.fromEntries(
    Arr.map(
      Arr.filter(Str.split(stdout, '\n'), (line) => Str.includes('=')(line)),
      (line) => {
        const eq = Option.getOrElse(Str.indexOf('=')(line), () => -1);

        return [Str.slice(0, eq)(line), Str.slice(eq + 1)(line)] as const;
      },
    ),
  );

export const makeServiceStep = (input: ServiceInput): Step<ServiceOutput> => {
  const step = { kind: 'service', name: input.name };
  const root = { sudo: true };
  const unit = quote(input.name);

  const show = Effect.map(
    runOrFail(
      step,
      `systemctl show -p LoadState -p ActiveState -p UnitFileState -p NeedDaemonReload ${unit}`,
    ),
    (result) => {
      const props = parseSystemctlShow(result.stdout);

      return {
        loadState: props.LoadState ?? '',
        activeState: props.ActiveState ?? '',
        unitFileState: props.UnitFileState ?? '',
        needDaemonReload: props.NeedDaemonReload === 'yes',
      };
    },
  );

  const plan = (current: Effect.Success<typeof show>) => ({
    daemonReload: input.daemonReload === true && current.needDaemonReload,
    enable:
      input.enabled !== undefined &&
      TOGGLEABLE.has(current.unitFileState) &&
      (current.unitFileState === 'enabled') !== input.enabled,
    start: input.state === 'started' && !isActive(current.activeState),
    stop: input.state === 'stopped' && isActive(current.activeState),
    restart: input.state === 'restarted',
    reload: input.state === 'reloaded',
  });

  return {
    ...step,
    notify: input.notify,
    policy: input.policy,
    verify: input.state !== 'restarted' && input.state !== 'reloaded',
    check: Effect.gen(function* () {
      const current = yield* show;
      const todo = plan(current);

      if (!Arr.some(Rec.values(todo), (flag) => flag)) {
        return converged({
          activeState: current.activeState,
          unitFileState: current.unitFileState,
        });
      }

      const live = {
        loadState: current.loadState,
        activeState: current.activeState,
        unitFileState: current.unitFileState,
      };

      const wanted: Pick<ServiceInput, 'enabled' | 'state'> = {};

      if (input.enabled !== undefined) wanted.enabled = input.enabled;

      if (input.state !== undefined) wanted.state = input.state;

      return diverged(
        todo.daemonReload ? { ...live, needDaemonReload: true } : live,
        wanted,
      );
    }),
    apply: Effect.gen(function* () {
      const current = yield* show;
      const todo = plan(current);

      const commands = [
        ...(todo.daemonReload ? ['systemctl daemon-reload'] : []),
        ...(todo.enable
          ? [
              `systemctl ${input.enabled === true ? 'enable' : 'disable'} ${unit}`,
            ]
          : []),
        ...(todo.start ? [`systemctl start ${unit}`] : []),
        ...(todo.stop ? [`systemctl stop ${unit}`] : []),
        ...(todo.restart ? [`systemctl restart ${unit}`] : []),
        ...(todo.reload ? [`systemctl reload ${unit}`] : []),
      ];

      yield* Effect.forEach(
        commands,
        (command) => runOrFail(step, command, root),
        { concurrency: 1, discard: true },
      );

      const after = yield* show;

      return applied({
        activeState: after.activeState,
        unitFileState: after.unitFileState,
      });
    }),
  };
};

/** A systemd unit's enablement and run state. */
export const service = (input: ServiceInput) => execute(makeServiceStep(input));
