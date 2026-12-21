import { Array, Effect, String } from 'effect';

import { runCapture } from '../engine/process.ts';
import type { RepoCheck } from './types.ts';

const FLAKE = 'flake.nix';

// Formats with the flake's own formatter (alejandra) through `nix fmt`. Runs
// as a CLI check rather than a shell script so the package script works on
// Windows, where nix itself is not installed and the check is skipped.
// Every tracked .nix file, not only flake.nix: a repo whose Nix lives in
// modules beside the flake gets them all checked, and git skips what is
// ignored (result links, .external clones) without a list kept here.
export const nixFmtCheck: RepoCheck = {
  name: 'nix-fmt',
  description:
    'Every tracked .nix file is formatted by the flake formatter (skipped without nix)',
  run: Effect.fnUntraced(function* (repo, { fix }) {
    if (!(yield* repo.exists(FLAKE))) {
      return { ok: true, report: `no ${FLAKE}; skipped`, fixes: [] };
    }

    const listed = yield* runCapture(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '--', '*.nix'],
      repo.root,
    );

    // Outside a git checkout, fall back to the flake alone. `--cached` still
    // lists a file deleted from the working tree, which nix fmt can't open.
    const tracked =
      listed.code === 0
        ? Array.filter(String.split(listed.stdout, '\n'), String.isNonEmpty)
        : [FLAKE];

    const files = yield* Effect.filter(tracked, (file: string) =>
      repo.exists(file),
    );

    // `-c` is alejandra's check mode; everything after `--` goes to it.
    const args = fix ? ['fmt', '--', ...files] : ['fmt', '--', '-c', ...files];
    const { code, stdout, stderr } = yield* runCapture('nix', args, repo.root);

    if (code === -1) {
      return { ok: true, report: 'nix not installed; skipped', fixes: [] };
    }

    const output = String.trim(`${stdout}\n${stderr}`);

    if (code === 0) return { ok: true, report: output, fixes: [] };

    return {
      ok: false,
      report: fix ? output : `${output}\nFix: shoemaker check nix-fmt --fix`,
      fixes: [],
    };
  }),
};
