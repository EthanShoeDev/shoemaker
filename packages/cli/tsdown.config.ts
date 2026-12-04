import { defineConfig } from 'tsdown';

export default defineConfig({
  // bin.mjs keeps src/bin.ts's `#!/usr/bin/env bun` hashbang: the published
  // bin runs under bun (importing shoemaker.config.ts).
  entry: {
    bin: 'src/bin.ts',
    'config/index': 'src/config/index.ts',
  },
  // Declarations for src only: the default tsconfig also covers test/, which
  // imports repo fixtures and would emit .d.ts files beside them.
  tsconfig: 'tsconfig.build.json',
  // A host's root `overrides` pin every Effect package to its own version, so
  // a CLI that imported them would run on the Effect the repo is leaving
  // during the very sync that moves it. The declarations keep importing them.
  deps: {
    // @effect/platform-bun's Redis loads the runtime's `bun` module.
    neverBundle: ['bun'],
    alwaysBundle: [/^effect(?:\/|$)/u, /^@effect\//u],
    dts: { alwaysBundle: [] },
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
