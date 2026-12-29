import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, named for the upstream package it
  // stands in for, plus the alchemy-shell binary.
  entry: {
    'distilled-grafana': 'distilled-grafana/src/index.ts',
    gitea: 'gitea/src/index.ts',
    // Alchemy's CLI loads it by package.json's `alchemy.contributes`.
    'gitea-contributions': 'gitea/src/contributions.ts',
    grafana: 'grafana/src/index.ts',
    'grafana-contributions': 'grafana/src/contributions.ts',
    infisical: 'infisical/src/index.ts',
    'infisical-contributions': 'infisical/src/contributions.ts',
    secrets: 'secrets/src/index.ts',
    shell: 'shell/src/index.ts',
    'shell-bin': 'shell/src/bin.ts',
    ssh: 'ssh/src/index.ts',
    'stack-secrets': 'stack-secrets/src/index.ts',
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
