import { agentMcpCheck } from './agent-mcp.ts';
import { catalogCheck } from './catalog.ts';
import { effectVersionsCheck } from './effect-versions.ts';
import { lintIgnoresCheck } from './lint-ignores.ts';
import { nixFmtCheck } from './nix-fmt.ts';
import { packageBoundariesCheck } from './package-boundaries.ts';
import { patchesCheck } from './patches.ts';
import { tsCoverageCheck } from './ts-coverage.ts';
import type { RepoCheck } from './types.ts';

export const repoChecks: ReadonlyArray<RepoCheck> = [
  catalogCheck,
  effectVersionsCheck,
  patchesCheck,
  packageBoundariesCheck,
  lintIgnoresCheck,
  nixFmtCheck,
  tsCoverageCheck,
  agentMcpCheck,
];
