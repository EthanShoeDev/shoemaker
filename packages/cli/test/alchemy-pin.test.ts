import { assert, describe, it } from '@effect/vitest';
import { Option } from 'effect';

import {
  AlchemyMove,
  moveCatalog,
  moveCommit,
  planMove,
} from '../../../scripts/lib/alchemy-pin.ts';

const tarball = (name: string, hash: string) =>
  `https://pkg.alchemy.run/${name}/-/${hash}.tgz`;

describe('Alchemy pin moves', () => {
  it('stays put on the pinned commit', () => {
    assert.isTrue(
      AlchemyMove.$is('Current')(planMove('aaaaaaa', 'aaaaaaa', [])),
    );
  });

  it('moves every name together, or none', () => {
    const resolved = [
      ['alchemy', Option.some(tarball('alchemy', 'a1'))],
      ['@alchemy.run/infisical', Option.none()],
    ] as const;
    const held = planMove('aaaaaaa', 'bbbbbbb', resolved);
    assert.isTrue(AlchemyMove.$is('Held')(held));
    assert.deepStrictEqual(AlchemyMove.$is('Held')(held) ? held.missing : [], [
      '@alchemy.run/infisical',
    ]);

    const moved = planMove('aaaaaaa', 'bbbbbbb', [
      ['alchemy', Option.some(tarball('alchemy', 'a1'))],
      [
        '@alchemy.run/infisical',
        Option.some(tarball('@alchemy.run/infisical', 'i1')),
      ],
    ]);
    assert.deepStrictEqual(
      AlchemyMove.$is('Move')(moved) ? moved.tarballs : {},
      {
        alchemy: tarball('alchemy', 'a1'),
        '@alchemy.run/infisical': tarball('@alchemy.run/infisical', 'i1'),
      },
    );
  });

  it('rewrites only the commit constant and the Alchemy catalog pins', () => {
    assert.strictEqual(
      moveCommit(
        "export const alchemyCommit = 'aaaaaaa';\n",
        'aaaaaaa',
        'bbbbbbb',
      ),
      "export const alchemyCommit = 'bbbbbbb';\n",
    );
    const catalog = {
      alchemy: tarball('alchemy', 'old'),
      effect: '4.1.7',
    };
    const text = `{\n  "alchemy": "${catalog.alchemy}",\n  "effect": "4.1.7"\n}\n`;
    assert.strictEqual(
      moveCatalog(text, catalog, { alchemy: tarball('alchemy', 'new') }),
      `{\n  "alchemy": "${tarball('alchemy', 'new')}",\n  "effect": "4.1.7"\n}\n`,
    );
  });
});
