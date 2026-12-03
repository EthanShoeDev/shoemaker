import {
  Array as Arr,
  Effect,
  Predicate,
  Record as Rec,
  Result,
  String as Str,
} from 'effect';
import { Json5, Toml } from 'effect/encoding';

import {
  MCP_SOURCE,
  NATIVE_MCP_MAPS,
} from '../generators/root/agent-tooling.ts';
import type { RepoCheck } from './types.ts';

// Rulesync's own examples put the schema inside the server map.
const NOT_A_SERVER = '$schema';

// The server IDs a file declares under `key`, or why they cannot be read. An
// absent file or map declares none.
const serverIds = (
  path: string,
  text: string | undefined,
  key: string,
): Result.Result<ReadonlyArray<string>, string> => {
  if (text === undefined) return Result.succeed([]);
  const toml = Str.endsWith('.toml')(path);
  const parsed = toml ? Toml.parse(text) : Json5.parse(text);
  if (Result.isFailure(parsed))
    return Result.fail(`${path} is not valid ${toml ? 'TOML' : 'JSONC'}`);
  const document = parsed.success;
  if (!Predicate.isObject(document))
    return Result.fail(`${path} is not an object`);
  const servers = document[key];
  if (servers === undefined) return Result.succeed([]);
  if (!Predicate.isObject(servers))
    return Result.fail(`${path}: \`${key}\` is not a map of servers`);
  return Result.succeed(
    Arr.filter(Rec.keys(servers), (id) => id !== NOT_A_SERVER),
  );
};

const list = (ids: ReadonlyArray<string>) => Arr.join(ids, ', ');

// Rulesync's check compares each harness's file with what it would write, so
// a harness block that drops a shared server still passes there. This one
// holds every harness to the shared IDs; their fields may differ.
export const agentMcpCheck: RepoCheck = {
  name: 'agent-mcp',
  description: `each harness's project MCP config declares exactly the servers in ${MCP_SOURCE}`,
  run: Effect.fnUntraced(function* (repo) {
    const sourceText = yield* repo.read(MCP_SOURCE);
    const source = serverIds(MCP_SOURCE, sourceText, 'mcpServers');
    if (Result.isFailure(source))
      return { ok: false, report: source.failure, fixes: [] };
    const shared = source.success;
    const problems = yield* Effect.forEach(
      NATIVE_MCP_MAPS,
      ({ path, key }) =>
        Effect.map(repo.read(path), (text) =>
          Result.match(serverIds(path, text, key), {
            onFailure: (problem) => [problem],
            onSuccess: (ids) => {
              const missing = Arr.difference(shared, ids);
              const extra = Arr.difference(ids, shared);
              return Arr.map(
                [
                  ...(missing.length > 0 ? [`missing ${list(missing)}`] : []),
                  ...(extra.length > 0
                    ? [`not in ${MCP_SOURCE}: ${list(extra)}`]
                    : []),
                ],
                (problem) => `${path}: ${problem}`,
              );
            },
          }),
        ),
      { concurrency: NATIVE_MCP_MAPS.length },
    );
    const found = Arr.flatten(problems);
    if (found.length === 0) {
      return {
        ok: true,
        report: `${NATIVE_MCP_MAPS.length} harness configs declare the ${shared.length} server(s) in ${MCP_SOURCE}`,
        fixes: [],
      };
    }
    return {
      ok: false,
      report: Arr.join(
        [
          ...found,
          `Declare every server in ${MCP_SOURCE} (a harness block may change its fields, not drop it), then run \`bun run agents:sync\`. To keep a server added in one harness, import it first (see AGENTS.md).`,
        ],
        '\n',
      ),
      fixes: [],
    };
  }),
};
