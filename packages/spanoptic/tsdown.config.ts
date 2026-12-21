import { defineConfig } from 'tsdown';

export default defineConfig({
  // bin.mjs keeps src/bin.ts's `#!/usr/bin/env bun` hashbang: @opentui/core
  // loads its native renderer through bun:ffi, so the bin needs bun.
  entry: ['src/index.ts', 'src/cli.ts', 'src/bin.ts'],
  dts: { sourcemap: true },
  sourcemap: true,
});
