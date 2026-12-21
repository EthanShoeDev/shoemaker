// oxlint-disable-next-line effecttsgo/node-builtin-import -- readPipedStdin takes a Node stream, as process.stdin is one
import { PassThrough } from 'node:stream';

import { assert, describe, it } from '@effect/vitest';
import * as Alchemist from 'alchemy/Alchemist';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Path from 'effect/Path';
import * as Str from 'effect/String';

import {
  loadStackSecrets,
  readPipedStdin,
  readProcessEnv,
  runCli,
  trimTrailingNewline,
} from '../shell/src/index.ts';
import { fakeWrites } from './fixtures/definitions-stack.ts';

const definitionsStackPath = (path: Path.Path) =>
  path.resolve(import.meta.dirname, './fixtures/definitions-stack.ts');

const evaluations = () =>
  // SAFETY: the fixture stack sets this counter on globalThis; an unset one reads as undefined, which the default covers
  (globalThis as { definitionsStackEvaluations?: number })
    .definitionsStackEvaluations ?? 0;

describe('secretDefinitions loading', () => {
  it.effect(
    'reads secretDefinitions from the one evaluation of the entrypoint',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        // This file imports the fixture itself (for its fake store), which
        // may count once in vitest's own module graph.
        const before = evaluations();

        const first = yield* loadStackSecrets({
          entrypoint: definitionsStackPath(path),
          stage: 'prod',
          shellEnv: { USER: 'alice' },
        });

        const afterFirst = evaluations();
        yield* loadStackSecrets({
          entrypoint: definitionsStackPath(path),
          stage: 'dev_alice',
          shellEnv: { USER: 'alice' },
        });
        assert.isAtMost(afterFirst - before, 1);
        assert.strictEqual(evaluations(), afterFirst);
        assert.deepStrictEqual(
          Arr.map(
            first.definitions?.definitions ?? [],
            (definition) => definition.name,
          ),
          [
            'BOARD_TOKEN',
            'DATABASE_URL',
            'DISCORD_WEBHOOK_URL',
            'MAC_SIGNING_P12_BASE64',
            'SENTRY_AUTH_TOKEN',
          ],
        );
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('loads a stack without secretDefinitions as before', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const result = yield* loadStackSecrets({
        entrypoint: path.resolve(
          import.meta.dirname,
          './fixtures/shell-stack.ts',
        ),
        stage: 'prod',
        shellEnv: { USER: 'alice' },
      });

      assert.isUndefined(result.definitions);
      assert.strictEqual(result.loaded.API_KEY, 'prod-secret-key-987654');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});

const run = (
  argv: ReadonlyArray<string>,
  options: {
    readonly shellEnv?: Record<string, string>;
    readonly value?: string;
  } = {},
) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    let stdout = '';
    let stderr = '';

    const code = yield* runCli(['-c', definitionsStackPath(path), ...argv], {
      shellEnv: { ...readProcessEnv(), USER: 'alice', ...options.shellEnv },
      stdoutIsTty: false,
      stderrIsTty: false,
      writeStdout: (chunk) => {
        stdout += chunk;
      },
      writeStderr: (chunk) => {
        stderr += chunk;
      },
      forwardSignals: false,
      readValue: () => Effect.succeed(options.value ?? ''),
    });

    return { code, stdout, stderr };
  });

// Values the fake backend holds, none of which may reach any output.
const VALUES = [
  'prod-sentry-token-123456',
  'postgres://db.example/prod',
  'prod-board-token-abcdef',
  'ci-only-token-zyxwvu',
  'MARKER-dev-url',
];

const assertNoValues = (text: string) => {
  for (const value of VALUES) assert.notInclude(text, value);
};

describe('alchemy-shell check', () => {
  it.effect(
    'reports a missing prod value, an unset optional one and undefined names',
    () =>
      Effect.gen(function* () {
        const { code, stdout } = yield* run(['check', '--stage', 'prod']);
        assert.strictEqual(code, 1);
        assert.include(
          stdout,
          'Secrets for stage prod (project fixture environment prod):',
        );
        assert.match(
          stdout,
          /missing +MAC_SIGNING_P12_BASE64 - Developer ID certificate/u,
        );
        assert.match(stdout, /present +SENTRY_AUTH_TOKEN/u);
        assert.match(stdout, /unset +DISCORD_WEBHOOK_URL/u);
        assert.include(stdout, 'Loaded but not defined: CLOUDFLARE_API_TOKEN');
        assert.include(
          stdout,
          '1 of 5 defined values for stage prod are missing, empty or invalid.',
        );
        assertNoValues(stdout);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect(
    'skips a prod-only value at a dev stage and redacts an invalid one',
    () =>
      Effect.gen(function* () {
        const { code, stdout } = yield* run(['check', '--stage', 'dev_alice']);
        assert.strictEqual(code, 1);
        assert.notInclude(stdout, 'MAC_SIGNING_P12_BASE64');
        assert.match(stdout, /empty +SENTRY_AUTH_TOKEN/u);
        assert.match(
          stdout,
          /invalid +DATABASE_URL - Postgres connection \(Expected/u,
        );
        assert.match(stdout, /missing +BOARD_TOKEN - .*the stack writes it/u);
        assertNoValues(stdout);
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('does not count a value the shell exports', () =>
    Effect.gen(function* () {
      const { stdout } = yield* run(['check', '--stage', 'dev_alice'], {
        shellEnv: { SENTRY_AUTH_TOKEN: 'shell-token-value-0000' },
      });

      assert.match(stdout, /empty +SENTRY_AUTH_TOKEN/u);
      assert.notInclude(stdout, 'shell-token-value-0000');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('fails naming secretDefinitions for a stack without them', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      let stderr = '';

      const code = yield* runCli(
        [
          'check',
          '--stage',
          'prod',
          '-c',
          path.resolve(import.meta.dirname, './fixtures/shell-stack.ts'),
        ],
        {
          shellEnv: { USER: 'alice' },
          writeStderr: (chunk) => {
            stderr += chunk;
          },
        },
      );

      assert.strictEqual(code, 1);
      assert.include(stderr, 'defines no secrets');
      assert.include(stderr, 'secretDefinitions');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});

describe('alchemy-shell checks before running', () => {
  const marker = ['bun', '-e', 'process.stdout.write("started")'];

  it.effect('does not start the command when a defined value is missing', () =>
    Effect.gen(function* () {
      const { code, stdout, stderr } = yield* run([
        '--stage',
        'prod',
        '--',
        ...marker,
      ]);

      assert.strictEqual(code, 1);
      assert.notInclude(stdout, 'started');
      assert.include(stderr, 'MAC_SIGNING_P12_BASE64');
      assert.include(stderr, 'did not start');
      assert.include(stderr, '--no-check');
      assertNoValues(stderr);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('checks only the --only names', () =>
    Effect.gen(function* () {
      const { code, stdout } = yield* run([
        '--stage',
        'prod',
        '--only',
        'SENTRY_AUTH_TOKEN',
        '--',
        ...marker,
      ]);

      assert.strictEqual(code, 0);
      assert.include(stdout, 'started');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('fails an empty --only value', () =>
    Effect.gen(function* () {
      const { code, stdout, stderr } = yield* run([
        '--stage',
        'dev_alice',
        '--only',
        'SENTRY_AUTH_TOKEN',
        '--',
        ...marker,
      ]);

      assert.strictEqual(code, 1);
      assert.notInclude(stdout, 'started');
      assert.match(stderr, /empty +SENTRY_AUTH_TOKEN/u);
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('starts anyway with --no-check', () =>
    Effect.gen(function* () {
      const { code, stdout } = yield* run([
        '--stage',
        'prod',
        '--no-check',
        '--',
        ...marker,
      ]);

      assert.strictEqual(code, 0);
      assert.include(stdout, 'started');
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});

describe('alchemy-shell set', () => {
  it.effect(
    'writes a value with its description, trimming one newline, without printing it',
    () =>
      Effect.gen(function* () {
        const before = fakeWrites().length;

        const { code, stdout, stderr } = yield* run(
          ['set', 'SENTRY_AUTH_TOKEN', '--stage', 'prod', '--replace'],
          { value: 'new-sentry-token-555\n' },
        );

        assert.strictEqual(code, 0, stderr);
        assert.deepStrictEqual(fakeWrites().slice(before), [
          {
            name: 'SENTRY_AUTH_TOKEN',
            value: 'new-sentry-token-555',
            comment: 'Sentry MCP and symbol upload',
            environment: 'prod',
          },
        ]);
        assert.include(
          stderr,
          'shell.secret_written name=SENTRY_AUTH_TOKEN target="project fixture environment prod"',
        );
        assert.notInclude(stdout + stderr, 'new-sentry-token-555');
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  it.effect('keeps the newline with --raw', () =>
    Effect.gen(function* () {
      const before = fakeWrites().length;

      const { code } = yield* run(
        ['set', 'DISCORD_WEBHOOK_URL', '--stage', 'prod', '--raw'],
        { value: 'https://hooks.example/abc\n' },
      );

      assert.strictEqual(code, 0);
      assert.strictEqual(
        fakeWrites()[before]?.value,
        'https://hooks.example/abc\n',
      );
    }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );

  const refusals: ReadonlyArray<
    readonly [string, ReadonlyArray<string>, string, RegExp]
  > = [
    [
      'an existing value without --replace',
      ['set', 'SENTRY_AUTH_TOKEN', '--stage', 'prod'],
      'tok-12345678',
      /--replace/u,
    ],
    [
      'a prod-only value at a dev stage',
      ['set', 'MAC_SIGNING_P12_BASE64'],
      'cert-12345678',
      /defined for stage prod only.*--stage/u,
    ],
    [
      'a value the stack fills',
      ['set', 'BOARD_TOKEN', '--stage', 'prod'],
      'tok-12345678',
      /stack writes BOARD_TOKEN/u,
    ],
    [
      'an undefined name',
      ['set', 'NOT_DEFINED', '--stage', 'prod'],
      'tok-12345678',
      /NOT_DEFINED has no definition/u,
    ],
    [
      'an empty value',
      ['set', 'DISCORD_WEBHOOK_URL', '--stage', 'prod'],
      '\n',
      /No value given/u,
    ],
    [
      'a value its schema rejects',
      ['set', 'DATABASE_URL', '--stage', 'prod', '--replace'],
      'nope MARKER-bad-url',
      /DATABASE_URL is invalid: Expected/u,
    ],
  ];

  for (const [label, argv, value, message] of refusals) {
    it.effect(`refuses ${label} and writes nothing`, () =>
      Effect.gen(function* () {
        const before = fakeWrites().length;
        const { code, stdout, stderr } = yield* run(argv, { value });
        assert.strictEqual(code, 1);
        assert.match(stderr, message);
        assert.strictEqual(fakeWrites().length, before);

        if (Str.trim(value) !== '') {
          assert.notInclude(stdout + stderr, Str.trim(value));
        }
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
    );
  }
});

describe('set input', () => {
  it('trims one trailing newline', () => {
    assert.strictEqual(trimTrailingNewline('a\r\n'), 'a');
    assert.strictEqual(trimTrailingNewline('a\n\n'), 'a\n');
    assert.strictEqual(trimTrailingNewline('a'), 'a');
  });

  it.live('reads piped input to its end', () =>
    Effect.gen(function* () {
      const stream = new PassThrough();
      stream.end('piped-value');
      const value = yield* readPipedStdin(stream, 1000);
      assert.strictEqual(value, 'piped-value');
    }),
  );

  it.live('fails when nothing arrives instead of hanging', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(readPipedStdin(new PassThrough(), 50));
      assert.isTrue(Exit.isFailure(exit));
    }),
  );
});
