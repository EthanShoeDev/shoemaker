import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Str from 'effect/String';

import { quote } from '../internal/quote.ts';
import {
  applied,
  converged,
  diverged,
  execute,
  StepFailed,
  type Step,
  type StepPolicy,
} from '../recipe.ts';
import { runOrFail } from './internal.ts';

export interface FirewalldInput {
  /** @default the firewall's default zone */
  zone?: string | undefined;
  /** Service names as firewalld knows them: `ssh`, `https`. */
  services?: ReadonlyArray<string> | undefined;
  /** Ports as firewalld writes them: `1666/tcp`, `8000-8010/udp`. */
  ports?: ReadonlyArray<string> | undefined;
  /**
   * Remove the zone's services and ports that are not declared, so the
   * declaration is the whole zone.
   * @default false
   */
  exclusive?: boolean | undefined;
  notify?: ReadonlyArray<string> | undefined;
  policy?: StepPolicy | undefined;
}

export interface FirewalldStatus {
  installed: boolean;
  active: boolean;
  enabled: boolean;
  zone: string;
  services: ReadonlyArray<string>;
  ports: ReadonlyArray<string>;
  /** Whether the running rules are the permanent ones. */
  inSync: boolean;
}

const words = (value: string | undefined) =>
  Arr.filter(Str.split(value ?? '', /\s+/), (word) => word !== '');

const sameSet = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && Arr.every(a, (item) => b.includes(item));

/** The `key=value` lines of the status script. */
export const parseFirewalldStatus = (stdout: string): FirewalldStatus => {
  const fields = new Map<string, string>();

  for (const line of Str.split(stdout, '\n')) {
    const at = Option.getOrElse(Str.indexOf('=')(line), () => -1);

    if (at > 0) {
      fields.set(Str.slice(0, at)(line), Str.trim(Str.slice(at + 1)(line)));
    }
  }

  const active = fields.get('active') === 'active';
  const services = words(fields.get('services'));
  const ports = words(fields.get('ports'));

  return {
    installed: fields.get('installed') === 'yes',
    active,
    enabled: fields.get('enabled') === 'enabled',
    zone: fields.get('zone') ?? '',
    services,
    ports,
    inSync:
      !active ||
      (sameSet(services, words(fields.get('runtimeServices'))) &&
        sameSet(ports, words(fields.get('runtimePorts')))),
  };
};

/**
 * Reads the permanent configuration (offline when the daemon is stopped) and,
 * when it runs, the runtime one, in one session.
 */
export const firewalldStatusScript = (zone: string | undefined) =>
  Arr.join(
    [
      'if ! command -v firewall-cmd >/dev/null 2>&1; then echo installed=no; exit 0; fi',
      'echo installed=yes',
      'state=$(systemctl is-active firewalld 2>/dev/null)',
      'echo "active=$state"',
      'echo "enabled=$(systemctl is-enabled firewalld 2>/dev/null)"',
      'if [ "$state" = active ]; then cmd="firewall-cmd --permanent"; else cmd=firewall-offline-cmd; fi',
      `zone=${zone === undefined ? '$($cmd --get-default-zone)' : quote(zone)}`,
      'echo "zone=$zone"',
      'echo "services=$($cmd --zone="$zone" --list-services)"',
      'echo "ports=$($cmd --zone="$zone" --list-ports)"',
      'if [ "$state" = active ]; then',
      '  echo "runtimeServices=$(firewall-cmd --zone="$zone" --list-services)"',
      '  echo "runtimePorts=$(firewall-cmd --zone="$zone" --list-ports)"',
      'fi',
    ],
    '\n',
  );

export const makeFirewalldStep = (
  input: FirewalldInput,
): Step<FirewalldStatus> => {
  const step = { kind: 'firewalld', name: input.zone ?? 'default zone' };
  const root = { sudo: true };
  const services = input.services ?? [];
  const ports = input.ports ?? [];

  const status = Effect.map(
    runOrFail(step, firewalldStatusScript(input.zone), root),
    (result) => parseFirewalldStatus(result.stdout),
  );

  // Adds before removes, so the rule the session itself runs over is never
  // missing, and a stopped daemon is written offline and started last.
  const plan = (current: FirewalldStatus) => {
    const cmd = current.active
      ? 'firewall-cmd --permanent'
      : 'firewall-offline-cmd';

    const zone = `--zone=${quote(current.zone)}`;

    const missing = (
      wanted: ReadonlyArray<string>,
      have: ReadonlyArray<string>,
    ) => Arr.filter(wanted, (item) => !have.includes(item));

    const edits = [
      ...Arr.map(
        missing(services, current.services),
        (service) => `${cmd} ${zone} --add-service=${quote(service)}`,
      ),
      ...Arr.map(
        missing(ports, current.ports),
        (port) => `${cmd} ${zone} --add-port=${quote(port)}`,
      ),
      ...(input.exclusive === true
        ? [
            ...Arr.map(
              missing(current.services, services),
              (service) => `${cmd} ${zone} --remove-service=${quote(service)}`,
            ),
            ...Arr.map(
              missing(current.ports, ports),
              (port) => `${cmd} ${zone} --remove-port=${quote(port)}`,
            ),
          ]
        : []),
    ];

    return [
      ...edits,
      // A reload drops runtime-only rules someone added by hand.
      ...(current.active && (edits.length > 0 || !current.inSync)
        ? ['firewall-cmd --reload']
        : []),
      ...(!current.active || !current.enabled
        ? ['systemctl enable --now firewalld']
        : []),
    ];
  };

  return {
    ...step,
    notify: input.notify,
    policy: input.policy,
    check: Effect.gen(function* () {
      const current = yield* status;

      if (!current.installed) {
        return diverged({ installed: false }, { installed: true });
      }

      if (plan(current).length === 0) return converged(current);

      return diverged(
        {
          active: current.active,
          enabled: current.enabled,
          services: current.services,
          ports: current.ports,
          inSync: current.inSync,
        },
        {
          active: true,
          enabled: true,
          services:
            input.exclusive === true
              ? services
              : [...new Set([...current.services, ...services])],
          ports:
            input.exclusive === true
              ? ports
              : [...new Set([...current.ports, ...ports])],
          inSync: true,
        },
      );
    }),
    apply: Effect.gen(function* () {
      const current = yield* status;

      if (!current.installed) {
        return yield* StepFailed.make({
          message: `firewalld[${step.name}]: not installed; install the firewalld package first`,
          kind: step.kind,
          step: step.name,
        });
      }

      yield* Effect.forEach(
        plan(current),
        (command) => runOrFail(step, command, root),
        { concurrency: 1, discard: true },
      );

      const after = yield* status;

      return applied(after);
    }),
  };
};

/**
 * One firewalld zone as a whole: its services and ports, with the daemon
 * enabled and running. The `ufw` step's counterpart on Fedora and RHEL.
 * `apply` writes the permanent configuration and reloads.
 */
export const firewalld = (input: FirewalldInput) =>
  execute(makeFirewalldStep(input));
