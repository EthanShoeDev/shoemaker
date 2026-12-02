import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, named for the upstream package it
  // stands in for.
  entry: { infisical: 'infisical/src/index.ts' },
  dts: { sourcemap: true },
  sourcemap: true,
});
