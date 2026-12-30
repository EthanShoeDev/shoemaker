import { describe, expect, it } from '@effect/vitest';
import { sha256 } from 'alchemy/Util/sha256';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Rec from 'effect/Record';
import * as Str from 'effect/String';
import * as TestClock from 'effect/testing/TestClock';

import { ExecTimeout } from '../ssh/src/errors.ts';
import * as Ssh from '../ssh/src/index.ts';
import { writeScript } from '../ssh/src/steps/internal.ts';
import { fakeClient } from './fake-ssh.ts';

describe('Ssh.Steps.apt', () => {
  it('counts a held package as installed', () => {
    expect(
      Ssh.Steps.parseDpkgQuery(
        Arr.join(
          [
            'nginx\thold ok installed\t1.24.0-2ubuntu7',
            'curl\tinstall ok installed\t8.5.0-2ubuntu10',
            'vim\tdeinstall ok config-files\t2:9.1.0016-1ubuntu7',
          ],
          '\n',
        ),
      ),
    ).toEqual({ nginx: '1.24.0-2ubuntu7', curl: '8.5.0-2ubuntu10' });
  });

  it('splits a version and architecture off a package spec', () => {
    expect(Ssh.Steps.parseAptSpec('nginx=1.24.0-2ubuntu7')).toEqual({
      name: 'nginx',
      version: '1.24.0-2ubuntu7',
    });
    expect(Ssh.Steps.parseAptSpec('libc6:arm64')).toEqual({
      name: 'libc6',
      version: undefined,
    });
  });

  it('parses installed and candidate versions from apt-cache policy', () => {
    expect(
      Ssh.Steps.parseAptCachePolicy(
        'nginx:\n  Installed: 1.24.0-2ubuntu7\n  Candidate: 1.24.0-2ubuntu7.1\n  Version table:\n',
      ),
    ).toEqual({
      nginx: { installed: '1.24.0-2ubuntu7', candidate: '1.24.0-2ubuntu7.1' },
    });
  });

  it.effect('diverges when a pinned version is not the installed one', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() =>
        Ssh.Testing.ok('nginx\tinstall ok installed\t1.24.0-2ubuntu7\n'),
      );

      const summary = yield* fake.run(
        () => Ssh.Steps.apt({ packages: ['nginx=1.26.0-1'] }),
        'check',
      );

      expect(summary.steps[0]?.diff).toEqual({
        current: { installed: { nginx: '1.24.0-2ubuntu7' } },
        desired: { installed: ['nginx=1.26.0-1'] },
      });
    }),
  );
});

describe('Ssh.Steps.dnf', () => {
  it('parses installed versions from rpm -q', () => {
    expect(
      Ssh.Steps.parseRpmQuery(
        'nginx\t1.26.3-1.fc42\npackage vim is not installed\n',
      ),
    ).toEqual({ nginx: '1.26.3-1.fc42' });
  });

  it('parses package names from dnf check-update', () => {
    expect(
      Ssh.Steps.parseCheckUpdate(
        '\nnginx.x86_64    2:1.28.0-1.fc42    updates\n',
      ),
    ).toEqual(['nginx']);
  });

  it.effect('diverges on latest when check-update exits 100', () =>
    Effect.gen(function* () {
      const fake = fakeClient(
        Ssh.Testing.inOrder([
          Ssh.Testing.ok('nginx\t1.26.3-1.fc42\n'),
          { code: 100, stdout: 'nginx.x86_64  2:1.28.0-1.fc42  updates\n' },
        ]),
      );

      const summary = yield* fake.run(
        () => Ssh.Steps.dnf({ packages: 'nginx', state: 'latest' }),
        'check',
      );

      expect(summary.pending).toEqual(['dnf[nginx]']);
      expect(summary.steps[0]?.diff?.current).toEqual({ outdated: ['nginx'] });
    }),
  );

  it.effect('installs only what is missing, so present never upgrades', () =>
    Effect.gen(function* () {
      let installed = 'firewalld\t0.9.3-13.el8\n';

      const fake = fakeClient((command) => {
        if (Str.startsWith('dnf -y -q install')(command)) {
          installed += 'dnf-automatic\t4.7.0-21.el8\n';
        }

        return Str.startsWith('rpm -q')(command)
          ? Ssh.Testing.ok(installed)
          : Ssh.Testing.ok();
      });

      const summary = yield* fake.run(() =>
        Ssh.Steps.dnf({ packages: ['dnf-automatic', 'firewalld'] }),
      );

      expect(summary.changed).toBe(1);
      expect(
        Arr.filter(fake.issued, (call) => Str.startsWith('dnf ')(call.command)),
      ).toEqual([
        { command: 'dnf -y -q install dnf-automatic', options: { sudo: true } },
      ]);
    }),
  );
});

describe('Ssh.Steps.firewalld', () => {
  const running = {
    installed: 'yes',
    active: 'active',
    enabled: 'enabled',
    zone: 'public',
    services: 'cockpit dhcpv6-client ssh',
    ports: '1666/tcp',
    runtimeServices: 'cockpit dhcpv6-client ssh',
    runtimePorts: '1666/tcp',
  };

  const status = (fields: Record<string, string>) =>
    Ssh.Testing.ok(
      Arr.join(
        Arr.map(Rec.toEntries(fields), ([key, value]) => `${key}=${value}`),
        '\n',
      ),
    );

  const isStatus = Str.startsWith('if ! command -v firewall-cmd');

  /** The mutating commands an apply sent, in order. */
  const edits = (issued: ReadonlyArray<Ssh.Testing.Issued>) =>
    Arr.filter(
      Arr.map(issued, (call) => call.command),
      (command) => !isStatus(command),
    );

  it('parses the status script', () => {
    expect(
      Ssh.Steps.parseFirewalldStatus(
        Arr.join(
          Arr.map(Rec.toEntries(running), ([key, value]) => `${key}=${value}`),
          '\n',
        ),
      ),
    ).toEqual({
      installed: true,
      active: true,
      enabled: true,
      zone: 'public',
      services: ['cockpit', 'dhcpv6-client', 'ssh'],
      ports: ['1666/tcp'],
      inSync: true,
    });
  });

  it.effect('is converged when the zone already allows what is declared', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => status(running));

      const summary = yield* fake.run(
        () => Ssh.Steps.firewalld({ services: ['ssh'], ports: ['1666/tcp'] }),
        'check',
      );

      expect(summary.pending).toEqual([]);
      expect(fake.issued).toHaveLength(1);
      expect(fake.issued[0]?.options.sudo).toBe(true);
    }),
  );

  it.effect('adds before it removes, then reloads', () =>
    Effect.gen(function* () {
      let current = { ...running, ports: '', runtimePorts: '' };

      const fake = fakeClient((command) => {
        if (isStatus(command)) return status(current);

        if (command === 'firewall-cmd --reload') {
          current = { ...running, services: 'ssh', runtimeServices: 'ssh' };
        }

        return Ssh.Testing.ok();
      });

      yield* fake.run(() =>
        Ssh.Steps.firewalld({
          services: ['ssh'],
          ports: ['1666/tcp'],
          exclusive: true,
        }),
      );

      expect(edits(fake.issued)).toEqual([
        'firewall-cmd --permanent --zone=public --add-port=1666/tcp',
        'firewall-cmd --permanent --zone=public --remove-service=cockpit',
        'firewall-cmd --permanent --zone=public --remove-service=dhcpv6-client',
        'firewall-cmd --reload',
      ]);
    }),
  );

  it.effect('reloads when only the runtime rules drifted', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() =>
        status({ ...running, runtimePorts: '1666/tcp 8080/tcp' }),
      );

      const summary = yield* fake.run(
        () => Ssh.Steps.firewalld({ ports: ['1666/tcp'] }),
        'check',
      );

      expect(summary.pending).toEqual(['firewalld[default zone]']);
    }),
  );

  it.effect('writes offline and starts the daemon last when stopped', () =>
    Effect.gen(function* () {
      let current: Parameters<typeof status>[0] = {
        installed: 'yes',
        active: 'inactive',
        enabled: 'disabled',
        zone: 'public',
        services: 'dhcpv6-client',
        ports: '',
      };

      const fake = fakeClient((command) => {
        if (isStatus(command)) return status(current);

        if (command === 'systemctl enable --now firewalld') {
          current = {
            ...running,
            services: 'dhcpv6-client ssh',
            runtimeServices: 'dhcpv6-client ssh',
            ports: '',
            runtimePorts: '',
          };
        }

        return Ssh.Testing.ok();
      });

      yield* fake.run(() => Ssh.Steps.firewalld({ services: ['ssh'] }));

      expect(edits(fake.issued)).toEqual([
        'firewall-offline-cmd --zone=public --add-service=ssh',
        'systemctl enable --now firewalld',
      ]);
    }),
  );
});

describe('Ssh.Steps.exec', () => {
  it.effect('skips the command when `creates` exists', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => Ssh.Testing.ok());

      const summary = yield* fake.run(() =>
        Ssh.Steps.exec({
          command: 'make install',
          creates: '/usr/local/bin/app',
        }),
      );

      expect(summary.changed).toBe(0);
      expect(Arr.map(fake.issued, (call) => call.command)).toEqual([
        'test -e /usr/local/bin/app',
      ]);
    }),
  );

  it.effect('matches `creates` globs', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => ({ code: 2 }));
      yield* fake.run(
        () => Ssh.Steps.exec({ command: 'unpack', creates: '/opt/app-*' }),
        'check',
      );

      expect(fake.issued[0]?.command).toBe(
        'ls -d -- /opt/app-* >/dev/null 2>&1',
      );
    }),
  );

  it.effect('reports no change when `changed` says so', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => Ssh.Testing.ok('already up to date'));

      const summary = yield* fake.run(() =>
        Ssh.Steps.exec({
          command: 'app migrate',
          changed: (result) =>
            !Str.includes('already up to date')(result.stdout),
        }),
      );

      expect(summary.changed).toBe(0);
    }),
  );

  it.effect('fails on a non-zero exit', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => ({ code: 2, stderr: 'boom' }));

      const error = yield* Effect.flip(
        fake.run(() => Ssh.Steps.exec({ command: 'false' })),
      );

      expect(error.message).toBe('exec[false]: command exited 2: boom');
    }),
  );
});

describe('Ssh.Steps.file', () => {
  it.effect('converges when content and mode match', () =>
    Effect.gen(function* () {
      const checksum = yield* sha256('hello\n');

      const fake = fakeClient(() =>
        Ssh.Testing.ok(`regular file|644 root root\n${checksum}\n`),
      );

      const summary = yield* fake.run(
        () =>
          Ssh.Steps.file({
            path: '/etc/motd',
            content: 'hello\n',
            mode: '0644',
          }),
        'check',
      );

      expect(summary.pending).toEqual([]);
    }),
  );

  it.effect('reports only what differs', () =>
    Effect.gen(function* () {
      const checksum = yield* sha256('hello\n');

      const fake = fakeClient(() =>
        Ssh.Testing.ok(`regular file|600 root root\n${checksum}\n`),
      );

      const summary = yield* fake.run(
        () =>
          Ssh.Steps.file({
            path: '/etc/motd',
            content: 'hello\n',
            mode: 0o644,
          }),
        'check',
      );

      expect(summary.steps[0]?.diff).toEqual({
        current: { mode: '600' },
        desired: { mode: '644' },
      });
    }),
  );

  it.effect('fails rather than converge on a file it cannot read', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => ({
        code: 1,
        stderr: "stat: cannot statx '/root/secret': Permission denied",
      }));

      const error = yield* Effect.flip(
        fake.run(
          () => Ssh.Steps.file({ path: '/root/secret', state: 'absent' }),
          'check',
        ),
      );

      expect(error._tag).toBe('shoemaker-alchemy/ssh/src/recipe/StepFailed');
      expect(error.message).toContain('Permission denied');
    }),
  );

  it('keeps the existing mode and owner on an atomic replace', () => {
    const script = writeScript('/etc/app.conf', { atomic: true });

    expect(script).toContain(`chmod --reference=/etc/app.conf "$t"`);
    expect(script).toContain(`chown --reference=/etc/app.conf "$t"`);
    expect(script).toMatch(/--reference[\s\S]*mv -f/);
  });
});

const markers = { begin: '# BEGIN', end: '# END' };

describe('Ssh.Steps.managedBlock', () => {
  it('replaces an existing block where it is', () => {
    expect(
      Ssh.Steps.rebuild('a\n# BEGIN\nold\n# END\nb\n', 'new', markers),
    ).toBe('a\n# BEGIN\nnew\n# END\nb\n');
  });

  it('appends a new block and is stable on a second run', () => {
    const once = Ssh.Steps.rebuild('a\n', 'block\n', markers);
    expect(once).toBe('a\n# BEGIN\nblock\n# END\n');
    expect(Ssh.Steps.rebuild(once ?? '', 'block\n', markers)).toBe(once);
  });

  it('refuses a file with one marker and not the other', () => {
    expect(
      Ssh.Steps.rebuild('a\n# BEGIN\nrest of the file\n', 'x', markers),
    ).toBeUndefined();
  });

  it.effect('fails on a missing file unless create is set', () =>
    Effect.gen(function* () {
      const missing = () => ({ code: 66 });
      const step = { path: '/etc/app.conf', block: 'x', commentPrefix: '#' };

      const error = yield* Effect.flip(
        fakeClient(missing).run(() => Ssh.Steps.managedBlock(step), 'check'),
      );

      expect(error.message).toContain('/etc/app.conf does not exist');

      const summary = yield* fakeClient(missing).run(
        () => Ssh.Steps.managedBlock({ ...step, create: true }),
        'check',
      );

      expect(summary.pending).toEqual(['managedBlock[/etc/app.conf#alchemy]']);
    }),
  );
});

describe('Ssh.Steps.package', () => {
  it.effect("picks the host's package manager", () =>
    Effect.gen(function* () {
      for (const [pkgManager, kind] of [
        ['apt', 'apt'],
        ['dnf', 'dnf'],
      ] as const) {
        const fake = fakeClient(() => Ssh.Testing.ok(), {
          facts: { pkgManager },
        });

        const summary = yield* fake.run(
          () => Ssh.Steps.package({ packages: 'git' }),
          'check',
        );

        expect(summary.pending).toEqual([`${kind}[git]`]);
      }
    }),
  );

  it.effect('fails on a host with neither apt nor dnf', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => Ssh.Testing.ok(), {
        facts: { distroId: 'alpine', pkgManager: undefined },
      });

      const error = yield* Effect.flip(
        fake.run(() => Ssh.Steps.package({ packages: 'git' }), 'check'),
      );

      expect(error.message).toContain(
        'no supported package manager (apt or dnf) on alpine',
      );
    }),
  );
});

const show = (props: Record<string, string>) =>
  Ssh.Testing.ok(
    Arr.join(
      Arr.map(
        Rec.toEntries({
          LoadState: 'loaded',
          ActiveState: 'active',
          UnitFileState: 'enabled',
          NeedDaemonReload: 'no',
          ...props,
        }),
        ([key, value]) => `${key}=${value}`,
      ),
      '\n',
    ),
  );

describe('Ssh.Steps.service', () => {
  it.effect('counts a static unit as enabled', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => show({ UnitFileState: 'static' }));

      const summary = yield* fake.run(
        () =>
          Ssh.Steps.service({
            name: 'nginx',
            enabled: true,
            state: 'started',
          }),
        'check',
      );

      expect(summary.pending).toEqual([]);
    }),
  );

  it.effect('leaves a static unit alone when asked to disable it', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => show({ UnitFileState: 'static' }));

      const summary = yield* fake.run(() =>
        Ssh.Steps.service({ name: 'nginx', enabled: false }),
      );

      expect(summary.changed).toBe(0);
    }),
  );

  it.effect('reloads systemd when a unit file changed on disk', () =>
    Effect.gen(function* () {
      let reloaded = false;

      const fake = fakeClient((command) => {
        if (command === 'systemctl daemon-reload') reloaded = true;

        return Str.startsWith('systemctl show')(command)
          ? show({ NeedDaemonReload: reloaded ? 'no' : 'yes' })
          : Ssh.Testing.ok();
      });

      const summary = yield* fake.run(() =>
        Ssh.Steps.service({ name: 'nginx', daemonReload: true }),
      );

      expect(summary.changed).toBe(1);
      expect(reloaded).toBe(true);
    }),
  );

  it.effect('restarts on every apply', () =>
    Effect.gen(function* () {
      const fake = fakeClient((command) =>
        Str.startsWith('systemctl show')(command) ? show({}) : Ssh.Testing.ok(),
      );

      const summary = yield* fake.run(() =>
        Ssh.Steps.service({ name: 'nginx', state: 'restarted' }),
      );

      expect(summary.changed).toBe(1);
      expect(Arr.map(fake.issued, (call) => call.command)).toContain(
        'systemctl restart nginx',
      );
    }),
  );
});

const rules = ['limit ssh', 'allow from 10.0.0.0/8 to any port 5432 proto tcp'];

describe('Ssh.Steps.ufw', () => {
  it('parses defaults, enablement and which rules are missing', () => {
    expect(
      Ssh.Steps.parseUfwStatus(
        Arr.join(
          [
            'incoming="DROP"',
            'outgoing="ACCEPT"',
            'enabled=no',
            'rule0=present',
            'rule1=missing',
          ],
          '\n',
        ),
        rules,
      ),
    ).toEqual({
      enabled: false,
      incoming: 'deny',
      outgoing: 'allow',
      missing: [rules[1]],
    });
  });

  it("checks each rule with ufw's own dry run", () => {
    expect(Ssh.Steps.ufwStatusScript(rules)).toContain(
      'ufw --dry-run allow from 10.0.0.0/8 to any port 5432 proto tcp',
    );
  });

  it.effect('adds only the missing rules, then enables', () =>
    Effect.gen(function* () {
      let enabled = false;

      const fake = fakeClient((command) => {
        if (Str.includes('--dry-run')(command)) {
          return Ssh.Testing.ok(
            Arr.join(
              [
                'incoming="DROP"',
                'outgoing="ACCEPT"',
                `enabled=${enabled ? 'yes' : 'no'}`,
                'rule0=present',
                `rule1=${enabled ? 'present' : 'missing'}`,
              ],
              '\n',
            ),
          );
        }

        if (command === 'ufw --force enable') enabled = true;

        return Ssh.Testing.ok();
      });

      yield* fake.run(() =>
        Ssh.Steps.ufw({ defaults: { incoming: 'deny' }, rules }),
      );

      expect(
        Arr.filter(
          Arr.map(fake.issued, (call) => call.command),
          (command) => !Str.includes('--dry-run')(command),
        ),
      ).toEqual([
        'ufw allow from 10.0.0.0/8 to any port 5432 proto tcp',
        'ufw --force enable',
      ]);
    }),
  );

  it.effect('reports a host without ufw as diverged', () =>
    Effect.gen(function* () {
      const fake = fakeClient(() => Ssh.Testing.ok('MISSING\n'));
      const summary = yield* fake.run(() => Ssh.Steps.ufw({ rules }), 'check');

      expect(summary.steps[0]?.diff?.current).toEqual({ installed: false });
    }),
  );
});

const inventory = (lines: ReadonlyArray<string>) =>
  Ssh.Testing.ok(`web\nworker\n__containers__\n${Arr.join(lines, '\n')}\n`);

const dryRun = (lines: ReadonlyArray<string>) =>
  Ssh.Testing.ok(
    Arr.join(
      Arr.map(lines, (line) => ` Container ${line} \n`),
      '',
    ),
  );

describe('Ssh.Steps.compose', () => {
  it('parses the configured services and their containers', () => {
    expect(
      Ssh.Steps.parseComposeInventory(
        'web\nworker\n__containers__\nweb app-web-1 running\nworker app-worker-1 exited\n',
      ),
    ).toEqual({
      configured: ['web', 'worker'],
      containers: [
        { service: 'web', name: 'app-web-1', state: 'running' },
        { service: 'worker', name: 'app-worker-1', state: 'exited' },
      ],
    });
  });

  it.effect(
    'is converged when every service runs and the dry run recreates none',
    () =>
      Effect.gen(function* () {
        const fake = fakeClient(
          Ssh.Testing.inOrder([
            inventory(['web app-web-1 running', 'worker app-worker-1 running']),
            dryRun(['app-web-1 Running', 'app-worker-1 Running']),
          ]),
        );

        const summary = yield* fake.run(
          () => Ssh.Steps.compose({ dir: '/opt/app' }),
          'check',
        );

        expect(summary.pending).toEqual([]);
        expect(fake.issued[1]?.command).toContain('up -d --dry-run');
        expect(fake.issued[1]?.options.cwd).toBe('/opt/app');
      }),
  );

  it.effect(
    'names the services the dry run would recreate, mapped by container name',
    () =>
      Effect.gen(function* () {
        const fake = fakeClient(
          Ssh.Testing.inOrder([
            inventory([
              'web custom-web running',
              'worker app-worker-1 running',
            ]),
            dryRun([
              'custom-web Recreate',
              'custom-web Recreated',
              'app-worker-1 Running',
            ]),
            Ssh.Testing.ok(),
            inventory([
              'web custom-web running',
              'worker app-worker-1 running',
            ]),
            inventory([
              'web custom-web running',
              'worker app-worker-1 running',
            ]),
            dryRun(['custom-web Running', 'app-worker-1 Running']),
          ]),
        );

        const summary = yield* fake.run(() =>
          Ssh.Steps.compose({
            dir: '/opt/app',
            envFiles: ['.env', '.env.custom'],
            wait: true,
          }),
        );

        expect(summary.changed).toBe(1);
        expect(summary.steps[0]?.diff?.current).toEqual({ stale: ['web'] });
        expect(fake.issued[2]?.command).toBe(
          'docker compose --env-file .env --env-file .env.custom up -d --wait',
        );
      }),
  );

  it.effect(
    'reports missing and stopped services without a dry run, which would wait on them',
    () =>
      Effect.gen(function* () {
        const fake = fakeClient(() =>
          inventory(['worker app-worker-1 exited']),
        );

        const summary = yield* fake.run(
          () => Ssh.Steps.compose({ dir: '/opt/app' }),
          'check',
        );

        expect(summary.pending).toEqual(['compose[/opt/app]']);
        expect(summary.steps[0]?.diff?.current).toEqual({
          stale: ['web', 'worker'],
        });
        expect(fake.issued).toHaveLength(1);
      }),
  );

  it.effect(
    "ignores a one-shot service's exited container, and the restart planned for it",
    () =>
      Effect.gen(function* () {
        const fake = fakeClient(
          Ssh.Testing.inOrder([
            inventory(['web app-web-1 running', 'worker app-worker-1 exited']),
            dryRun([
              'app-web-1 Running',
              'app-worker-1 Starting',
              'app-worker-1 Exited',
            ]),
          ]),
        );

        const summary = yield* fake.run(
          () => Ssh.Steps.compose({ dir: '/opt/app', oneShot: ['worker'] }),
          'check',
        );

        expect(summary.pending).toEqual([]);
      }),
  );
});

describe('Ssh.Steps.waitFor', () => {
  it.effect('says what it waited for when every probe hangs', () =>
    Effect.gen(function* () {
      const probe = ExecTimeout.make({
        message: 'remote command did not finish within 1s',
        host: '203.0.113.5',
        command: 'curl localhost',
        timeout: '1s',
      });

      const fiber = yield* Ssh.Steps.makeWaitForStep({
        name: 'health',
        command: 'curl localhost',
        interval: '1 second',
        timeout: '5 seconds',
        onTimeout: 'see the logs',
      }).apply.pipe(
        Effect.provideService(Ssh.Client, {
          host: '203.0.113.5',
          user: 'deploy',
          exec: () =>
            Effect.sleep('1 second').pipe(Effect.andThen(Effect.fail(probe))),
          upload: () => Effect.void,
          ping: Effect.void,
          redact: (value) => value,
        }),
        Effect.flip,
        Effect.forkChild,
      );

      yield* TestClock.adjust('1 minute');
      const error = yield* Fiber.join(fiber);

      expect(error.message).toBe(
        'waitFor[health]: condition not met within 5s: see the logs (remote command did not finish within 1s)',
      );
    }),
  );
});
