import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, named for the upstream package it
  // stands in for, plus the alchemy-shell binary.
  entry: {
    gitea: 'gitea/src/index.ts',
    // Alchemy's CLI loads it by package.json's `alchemy.contributes`.
    'gitea-contributions': 'gitea/src/Contributions.ts',
    infisical: 'infisical/src/index.ts',
    secrets: 'secrets/src/index.ts',
    shell: 'shell/src/index.ts',
    'shell-bin': 'shell/src/bin.ts',
    ssh: 'ssh/src/index.ts',
    'stack-secrets': 'stack-secrets/src/index.ts',
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
