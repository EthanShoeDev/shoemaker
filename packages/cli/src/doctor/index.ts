import { agentChecks } from './agents.ts';
import { alchemySecrets } from './alchemy-secrets.ts';
import { effectUiChecks } from './effect-ui.ts';
import { foldkitChecks } from './foldkit.ts';
import { ignoredSources } from './ignored-sources.ts';
import { lintChecks } from './lint.ts';
import { releaseChecks } from './release.ts';
import { secretsBackend } from './secrets-backend.ts';
import { securityChecks } from './security.ts';
import { themeChecks } from './theme.ts';
import { toolingChecks } from './tooling.ts';
import type { DoctorCheck } from './types.ts';

export const doctorChecks: ReadonlyArray<DoctorCheck> = [
  ...securityChecks,
  secretsBackend,
  alchemySecrets,
  ...lintChecks,
  ...toolingChecks,
  ignoredSources,
  ...agentChecks,
  ...releaseChecks,
  ...foldkitChecks,
  ...effectUiChecks,
  ...themeChecks,
];
