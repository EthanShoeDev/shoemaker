import { defineConfig } from 'tsdown';

export default defineConfig({
  // One per subpath in package.json, and the CLI's bin. `/alchemy` and
  // `/client` run from source (their Workers are bundled from their own
  // files, and both share one `BoardWorker`); only their types come from here.
  entry: {
    index: 'src/index.ts',
    server: 'src/server.ts',
    cli: 'src/cli.ts',
    alchemy: 'src/alchemy.ts',
    client: 'src/client.ts',
    bin: 'cli/src/bin.ts',
  },
  dts: { sourcemap: true },
  sourcemap: true,
});
