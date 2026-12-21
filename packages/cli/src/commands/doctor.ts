import { Array, Console, Effect } from 'effect';
import { Argument, Command } from 'effect/cli';

import { configExists, loadConfig } from '../config/load.ts';
import { doctorChecks } from '../doctor/index.ts';
import { ownCheckFindings } from '../doctor/own-checks.ts';
import { skillCopyFindings } from '../doctor/skills.ts';
import type { Finding } from '../doctor/types.ts';
import { makeRepo } from '../engine/repo-live.ts';
import { renderSummary, type Style } from '../engine/report.ts';
import { planRepo } from '../engine/sync.ts';
import { fail, resolveRoot, style } from './shared.ts';

const renderFinding = (finding: Finding, s: Style) => {
  const mark = finding.ok ? s.green('✓') : s.red('✗');
  const where = finding.path === undefined ? '' : s.dim(` (${finding.path})`);
  const lines = [`  ${mark} ${finding.message}${where}`];

  if (!finding.ok && finding.fix !== undefined) {
    lines.push(`      ${s.dim('fix:')} ${finding.fix}`);
  }

  return Array.join(lines, '\n');
};

export const runDoctor = Effect.fnUntraced(function* (directory: string) {
  const s = yield* style;
  const root = yield* resolveRoot(directory);
  const repo = yield* makeRepo(root);
  let failures = 0;

  yield* Effect.forEach(
    doctorChecks,
    Effect.fnUntraced(function* (check) {
      const findings = yield* check.run(repo);
      failures += Array.filter(findings, (f) => !f.ok).length;
      yield* Console.log(s.bold(check.id) + s.dim(` - ${check.description}`));
      yield* Console.log(
        findings.length === 0
          ? `  ${s.dim('nothing to check')}`
          : Array.join(
              Array.map(findings, (f) => renderFinding(f, s)),
              '\n',
            ),
      );
    }),
    { concurrency: 1, discard: true },
  );

  if (yield* configExists(root)) {
    const config = yield* loadConfig(root);
    const own = yield* ownCheckFindings(repo, config);

    if (own.length > 0) {
      failures += Array.filter(own, (f) => !f.ok).length;
      yield* Console.log(
        s.bold('own-checks') +
          s.dim(' - Every check in shoemaker.config.ts is a root script'),
      );
      yield* Console.log(
        Array.join(
          Array.map(own, (f) => renderFinding(f, s)),
          '\n',
        ),
      );
    }

    const { plan } = yield* planRepo(root, config);

    const kinds = Array.map(plan.kindChanges, ({ app, from, to }): Finding => ({
      ok: false,
      message: `apps/${app} is ${to} in shoemaker.config.ts but ${from} in shoemaker.lock.jsonc`,
      path: `apps/${app}`,
      fix: "run `shoemaker sync`: it replaces the old kind's starter files nobody edited and reports the edited ones",
    }));

    failures += kinds.length;

    if (kinds.length > 0) {
      yield* Console.log(
        s.bold('app-kinds') +
          s.dim(' - Each app has the kind it was last synced as'),
      );
      yield* Console.log(
        Array.join(
          Array.map(kinds, (f) => renderFinding(f, s)),
          '\n',
        ),
      );
    }

    const skills = skillCopyFindings(plan);
    failures += Array.filter(skills, (f) => !f.ok).length;

    if (skills.length > 0) {
      yield* Console.log(
        s.bold('agent-skills') +
          s.dim(' - The skills sync writes are as it wrote them'),
      );
      yield* Console.log(
        Array.join(
          Array.map(skills, (f) => renderFinding(f, s)),
          '\n',
        ),
      );
    }

    yield* Console.log(`\n${s.bold('sync plan')}\n${renderSummary(plan, s)}`);
  }

  if (failures > 0) {
    yield* Console.log(s.red(`\n${failures} problem(s) found`));

    return yield* fail(`${failures} doctor finding(s) failed`);
  }

  yield* Console.log(s.green('\nNo problems found'));
});

export const doctorCommand = Command.make(
  'doctor',
  {
    directory: Argument.String('directory').pipe(
      Argument.withDescription('Repo to audit'),
      Argument.withDefault('.'),
    ),
  },
  ({ directory }) => runDoctor(directory),
).pipe(
  Command.withDescription(
    'Audit any repo against the current preferences and report drift',
  ),
);
