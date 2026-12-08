import { agentChecks } from './agents.ts';
import { alchemyProfile } from './alchemy-profile.ts';
import { alchemySecrets } from './alchemy-secrets.ts';
import { effectUiChecks } from './effect-ui.ts';
import { ignoredSources } from './ignored-sources.ts';
import { infraFolder } from './infra-folder.ts';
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
  alchemyProfile,
  infraFolder,
  ...lintChecks,
  ...toolingChecks,
  ignoredSources,
  ...agentChecks,
  ...releaseChecks,
  ...effectUiChecks,
  ...themeChecks,
];
