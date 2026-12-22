import {
  Array,
  Console,
  Effect,
  FileSystem,
  Option,
  Order,
  Path,
  Record,
  Schema,
  String,
} from 'effect';
import { Digest } from 'effect/crypto';
import { HttpClient } from 'effect/http';

import {
  type SkillName,
  skillCatalog,
} from '../../packages/cli/src/generators/skills/catalog.ts';
import { repoRoot } from './packages.ts';

const MODULE = 'packages/cli/src/generators/skills/skills.gen.ts';
const INDEX = 'https://skills.kitlangton.com/.well-known/skills.json';

// The packages that ship their own skills, each in its `skills` folder.
const PACKAGE_SKILLS = [
  'packages/alchemy/skills',
  'packages/board/skills',
  'packages/wiki/skills',
];

const IndexFile = Schema.Struct({
  name: Schema.String,
  url: Schema.String,
  sha256: Schema.String,
});

const SkillsIndex = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      url: Schema.String,
      sha256: Schema.String,
      files: Schema.Array(IndexFile),
    }),
  ),
});

export class SkillDownloadFailed extends Schema.TaggedError<
  SkillDownloadFailed,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/scripts/lib/agent-skills/SkillDownloadFailed', {
  url: Schema.String,
  reason: Schema.String,
}) {
  override get message() {
    return `${this.url}: ${this.reason}`;
  }
}

const Line = Schema.fromJsonString(Schema.String);

// skill -> file inside its folder -> text.
type Skills = Readonly<Record<string, Readonly<Record<string, string>>>>;

interface Vendored {
  readonly skills: Skills;
  // Each of Kit's files, by `skill/file`: the SHA-256 his index listed.
  readonly hashes: Readonly<Record<string, string>>;
}

const kitNames = Array.filter(
  Record.keys(skillCatalog),
  (name) => skillCatalog[name].source === 'kit',
);

const ownKitNames = Array.filter(
  kitNames,
  (name) => skillCatalog[name].when === 'always',
);

const download = Effect.fnUntraced(function* (url: string, sha256: string) {
  const response = yield* HttpClient.get(url);

  if (response.status !== 200) {
    return yield* SkillDownloadFailed.make({
      url,
      reason: `status ${response.status}`,
    });
  }

  const buffer = yield* response.arrayBuffer;
  const bytes = new Uint8Array(buffer);
  const digest = yield* Digest.Digest;
  const actual = yield* digest.digestHex(Digest.sha256, bytes);

  if (actual !== sha256) {
    return yield* SkillDownloadFailed.make({
      url,
      reason: `SHA-256 ${actual}, where the index lists ${sha256}`,
    });
  }

  return new TextDecoder().decode(bytes);
});

// Kit's skills the catalog names, each file checked against his index.
const fetchKitSkills = Effect.gen(function* () {
  const response = yield* HttpClient.get(INDEX);
  const body = yield* response.json;
  const index = yield* Schema.decodeUnknownEffect(SkillsIndex)(body);

  const entries = yield* Effect.forEach(
    kitNames,
    Effect.fnUntraced(function* (name) {
      const entry = Array.findFirst(
        index.skills,
        (skill) => skill.name === name,
      );

      if (Option.isNone(entry)) {
        return yield* SkillDownloadFailed.make({
          url: INDEX,
          reason: `lists no skill named ${name}`,
        });
      }

      const files = [
        { name: 'SKILL.md', url: entry.value.url, sha256: entry.value.sha256 },
        ...entry.value.files,
      ];

      return yield* Effect.forEach(
        files,
        (file) =>
          Effect.map(download(file.url, file.sha256), (text) => ({
            skill: name,
            file: file.name,
            sha256: file.sha256,
            text,
          })),
        { concurrency: 4 },
      );
    }),
    { concurrency: 1 },
  );

  return Array.flatten(entries);
});

// Each package's skills, from its own folder.
const readPackageSkills = Effect.forEach(
  PACKAGE_SKILLS,
  Effect.fnUntraced(function* (folder) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repo = yield* repoRoot;
    const root = path.join(repo, folder);
    const found = yield* fs.glob('*/**/*', { root });

    const files = yield* Effect.filter(found, (file) =>
      Effect.map(
        fs.stat(path.join(root, file)),
        (info) => info.type === 'File',
      ),
    );

    return yield* Effect.forEach(
      files,
      (file) =>
        Effect.map(fs.readFileString(path.join(root, file)), (text) => {
          const [skill, ...rest] = String.split(file, '/');

          return { skill, file: Array.join(rest, '/'), text };
        }),
      { concurrency: 1 },
    );
  }),
  { concurrency: 1 },
).pipe(Effect.map(Array.flatten));

const bySkillAndFile = Order.mapInput(
  Order.String,
  (entry: readonly [string, unknown]) => entry[0],
);

const sortedRecord = <A>(record: Readonly<Record<string, A>>) =>
  Record.fromEntries(Array.sort(Record.toEntries(record), bySkillAndFile));

// One array entry per line, so an update diffs line by line.
const renderModule = Effect.fnUntraced(function* (vendored: Vendored) {
  const skills = yield* Effect.forEach(
    Record.toEntries(sortedRecord(vendored.skills)),
    Effect.fnUntraced(function* ([skill, files]) {
      const body = yield* Effect.forEach(
        Record.toEntries(files),
        Effect.fnUntraced(function* ([file, text]) {
          const key = yield* Schema.encodeEffect(Line)(file);

          const lines = yield* Effect.forEach(
            String.split(text, '\n'),
            (line) => Schema.encodeEffect(Line)(line),
            { concurrency: 1 },
          );

          return `    ${key}: [\n${Array.join(
            Array.map(lines, (line) => `      ${line},`),
            '\n',
          )}\n    ],`;
        }),
        { concurrency: 1 },
      );

      return `  ${yield* Schema.encodeEffect(Line)(skill)}: {\n${Array.join(body, '\n')}\n  },`;
    }),
    { concurrency: 1 },
  );

  const hashes = yield* Effect.forEach(
    Record.toEntries(sortedRecord(vendored.hashes)),
    Effect.fnUntraced(function* ([file, hash]) {
      return `  ${yield* Schema.encodeEffect(Line)(file)}: ${yield* Schema.encodeEffect(Line)(hash)},`;
    }),
    { concurrency: 1 },
  );

  return `// Written by scripts/update-agent-skills.ts; do not edit.
// Kit Langton's skills from ${INDEX}, each file
// checked against the SHA-256 it lists, and the packages' own from
// ${Array.join(PACKAGE_SKILLS, ', ')}. Skill -> file in its folder -> lines.
export const agentSkills: Readonly<
  Record<string, Readonly<Record<string, ReadonlyArray<string>>>>
> = {
${Array.join(skills, '\n')}
};

// Each of Kit's files, by skill/file: the SHA-256 his index listed.
export const kitSkillHashes: Readonly<Record<string, string>> = {
${Array.join(hashes, '\n')}
};
`;
});

// This repo has no shoemaker.config.ts for `sync` to write its skills from,
// so Kit's default ones, and the wiki's for its own wiki/, go straight into its skill
// folders. Each folder is replaced, so a file upstream dropped goes too.
const writeOwnSkills = Effect.fnUntraced(function* (skills: Skills) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;

  const targets = Array.flatMap([...ownKitNames, 'wiki'], (name: SkillName) =>
    Array.map(skillCatalog[name].roots, (skillRoot) => ({ name, skillRoot })),
  );

  yield* Effect.forEach(
    targets,
    Effect.fnUntraced(function* ({ name, skillRoot }) {
      const folder = path.join(root, skillRoot, name);
      yield* fs.remove(folder, { recursive: true, force: true });

      yield* Effect.forEach(
        Record.toEntries(skills[name] ?? {}),
        Effect.fnUntraced(function* ([file, text]) {
          const target = path.join(folder, file);
          yield* fs.makeDirectory(path.dirname(target), { recursive: true });
          yield* fs.writeFileString(target, text);
        }),
        { concurrency: 1, discard: true },
      );
    }),
    { concurrency: 1, discard: true },
  );
});

// Returns whether the module changed.
export const vendorAgentSkills = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const kit = yield* fetchKitSkills;
  const packaged = yield* readPackageSkills;

  const vendored = {
    skills: Record.map(
      Array.groupBy([...kit, ...packaged], (file) => file.skill),
      (group) =>
        sortedRecord(
          Record.fromEntries(
            Array.map(group, (file) => [file.file, file.text]),
          ),
        ),
    ),
    hashes: Record.fromEntries(
      Array.map(kit, (file) => [`${file.skill}/${file.file}`, file.sha256]),
    ),
  } satisfies Vendored;

  const module = yield* renderModule(vendored);
  const target = path.join(root, MODULE);

  const before = (yield* fs.exists(target))
    ? yield* fs.readFileString(target)
    : '';

  yield* fs.writeFileString(target, module);
  yield* writeOwnSkills(vendored.skills);

  yield* Console.log(
    `Agent skills: ${Record.size(vendored.skills)} skills, ${kit.length + packaged.length} files`,
  );

  return before !== module;
});
