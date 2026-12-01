import { Array as Arr, Option, String as Str } from 'effect';

import type { Renderer } from '../../engine/types.ts';
import { managed, region } from '../shared.ts';
import {
  ALCHEMY_SECRETS_NOTE,
  allEnvVars,
  appEnvVar,
  STAGES,
} from './env-vars.ts';
import type { EnvVar } from './model.ts';

// TOML cannot reopen a table, so each profile table holds its own region and
// project secrets go under the region, still inside that table.

const TOML_ESCAPES: Readonly<Record<string, string>> = {
  '"': String.raw`\"`,
  '\\': String.raw`\\`,
  '\b': String.raw`\b`,
  '\t': String.raw`\t`,
  '\n': String.raw`\n`,
  '\f': String.raw`\f`,
  '\r': String.raw`\r`,
};

const CONTROL = /^\p{Cc}$/u;

const tomlChar = (char: string) =>
  TOML_ESCAPES[char] ??
  (CONTROL.test(char)
    ? Option.match(Str.codePointAt(0)(char), {
        onNone: () => char,
        onSome: (code) => `\\u${Str.padStart(4, '0')(code.toString(16))}`,
      })
    : char);

// A TOML basic string: quote, backslash and control characters escaped.
const tomlString = (text: string) =>
  `"${Arr.join(Arr.map(Str.split('')(text), tomlChar), '')}"`;

const entry = (v: EnvVar) => {
  const fields = [
    `description = ${tomlString(v.description)}`,
    `required = ${v.required}`,
    // Secrets never carry committed defaults.
    ...(v.default === undefined || v.sensitive
      ? []
      : [`default = ${tomlString(v.default)}`]),
  ];
  return `${v.key} = { ${Arr.join(fields, ', ')} }`;
};

const profile = (name: string, body: string) =>
  `[profiles.${name}]\n${region(`profile-${name}`, body, '#')}\n`;

export const secretspecToml = (
  name: string,
  vars: ReadonlyArray<EnvVar>,
  alchemy = false,
) => {
  const project = region(
    'project',
    `# Declarative secret manifest for ${name}: what every process needs, not where
# it is stored. \`secretspec run --profile <stage> -- <command>\` materializes it.
# Docs: https://secretspec.dev/concepts/declarative/
#
# Values live in a remote provider, never in dotenv, keyring or another local
# one. Every repo uses the self-hosted Infisical; add to the end of this file:
#   [providers]
#   infisical = "infisical:///<project uuid>"
#   [defaults]
#   providers = ["infisical"]
# A profile reads the Infisical environment of the same name; append \`?env=\` to
# pin another. The host comes from INFISICAL_DOMAIN, which each machine and CI
# sets beside INFISICAL_CLIENT_ID and INFISICAL_CLIENT_SECRET. Unset, it falls
# back to Infisical's cloud, so check it first. The repo never contains the
# server's URL.${alchemy ? ALCHEMY_SECRETS_NOTE : ''}
[project]
name = ${tomlString(name)}
revision = "1.0"`,
    '#',
  );
  // Non-default profiles inherit every secret from `default` and only pin the
  // stage, the same way each deploy stage selects its own values.
  const stages = Arr.map(STAGES, (stage) =>
    profile(stage, entry({ ...appEnvVar, default: stage })),
  );
  return Arr.join(
    [
      `${project}\n`,
      profile('default', Arr.join(Arr.map(vars, entry), '\n')),
      ...stages,
    ],
    '\n',
  );
};

export const secretspecRenderer: Renderer = (ctx, aggregate) =>
  ctx.config.secrets === 'secretspec'
    ? [
        managed(
          'secretspec.toml',
          secretspecToml(
            ctx.config.name,
            allEnvVars(aggregate),
            ctx.config.infra.kind === 'alchemy',
          ),
        ),
      ]
    : [];
