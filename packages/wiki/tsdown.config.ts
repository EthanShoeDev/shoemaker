import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, and the bin.
  entry: {
    index: 'src/index.ts',
    alchemy: 'src/alchemy.ts',
    bin: 'src/bin.ts',
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
