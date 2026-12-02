import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, and the CLI's bin. `/alchemy` runs from
  // source (its Workers are bundled from their own files); only its types
  // come from here.
  entry: {
    index: 'src/index.ts',
    server: 'src/server.ts',
    cli: 'src/cli.ts',
    alchemy: 'src/alchemy.ts',
    bin: 'cli/src/bin.ts',
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
