import plugin from '../src/deterministic-error-tag.ts';
import { fixture, ruleOf, tester } from './rule-tester.ts';

const schema = "import { Schema } from 'effect';\n";
const errors = fixture('packages/lib/src/errors.ts');
const nested = fixture('packages/lib/src/store/index.ts');
const named = fixture('packages/lib/src/missing.ts');
const test = fixture('packages/lib/test/support.ts');

const tagged = (tag: string, name = 'NotFound') =>
  `${schema}export class ${name} extends Schema.TaggedError<${name}>()('${tag}', { id: Schema.String }) {}`;

tester.run(
  'error-tags/deterministic-error-tag',
  ruleOf(plugin, 'deterministic-error-tag'),
  {
    valid: [
      {
        name: 'its key',
        filename: errors,
        code: tagged('@fx/lib/errors/NotFound'),
      },
      {
        name: 'an index file is its folder',
        filename: nested,
        code: tagged('@fx/lib/store/NotFound'),
      },
      {
        name: 'a class named like its file, as tsgo compares them',
        filename: named,
        code: tagged('@fx/lib/missing', 'Missing'),
      },
      {
        name: 'outside src',
        filename: test,
        code: tagged('@fx/lib/test/support/NotFound'),
      },
      {
        name: "a Data.TaggedError is tsgo's",
        filename: errors,
        code: "import { Data } from 'effect';\nexport class NotFound extends Data.TaggedError('NotFound') {}",
      },
      {
        name: 'not an error',
        filename: errors,
        code: `${schema}export class Point extends Schema.TaggedClass<Point>()('Point', { x: Schema.Number }) {}`,
      },
    ],
    invalid: [
      {
        name: 'a kebab-case file keeps the class name',
        filename: fixture('packages/lib/src/not-found.ts'),
        code: tagged('NotFound'),
        output: tagged('@fx/lib/not-found/NotFound'),
        errors: [{ messageId: 'tag' }],
      },
      {
        name: 'a bare tag',
        filename: errors,
        code: tagged('NotFound'),
        output: tagged('@fx/lib/errors/NotFound'),
        errors: [{ messageId: 'tag' }],
      },
      {
        name: 'a namespaced tag of its own',
        filename: nested,
        code: tagged('Store.NotFound'),
        output: tagged('@fx/lib/store/NotFound'),
        errors: [{ messageId: 'tag' }],
      },
    ],
  },
);
