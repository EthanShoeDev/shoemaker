import { Effect, Schema } from 'effect';

import { formatContent } from '../engine/format.ts';
import { CONFIG_PATH } from './load.ts';
import { ShoemakerConfig } from './schema.ts';

interface Entry {
  readonly name: string;
  readonly kind: string;
}

// An `apps` / `packages` entry, as renderConfigFile prints it or inline for a
// one-line array. Names and kinds are kebab-case, so nothing needs escaping.
export const renderEntry = ({ name, kind }: Entry, indent: string) =>
  `${indent}{\n${indent}  name: '${name}',\n${indent}  kind: '${kind}',\n${indent}},`;

export const renderInlineEntry = ({ name, kind }: Entry) =>
  `{ name: '${name}', kind: '${kind}' }`;

const ConfigText = Schema.fromJsonString(ShoemakerConfig, { space: 2 });

// `shoemaker.config.ts` as oxfmt prints it, so a formatter run is a no-op.
export const renderConfigFile = Effect.fnUntraced(function* (
  config: ShoemakerConfig,
) {
  const text = yield* Schema.encodeEffect(ConfigText)(config);

  return yield* formatContent(
    CONFIG_PATH,
    `import { defineConfig } from 'shoemaker/config';\n\nexport default defineConfig(${text});\n`,
  );
});
