import plugin from '../src/no-renamed-effect-import.ts';
import { ruleOf, tester } from './rule-tester.ts';

const renamed = { messageId: 'renamed' };

tester.run(
  'effect-imports/no-renamed-effect-import',
  ruleOf(plugin, 'no-renamed-effect-import'),
  {
    valid: [
      "import { Array, Effect, String } from 'effect';",
      "import { HttpClient } from 'effect/http';",
      "import type { Option } from 'effect';",
      "import * as Arr from 'effect/Array';",
      "import { Array as Arr } from 'fp-ts';",
      "import { it as test } from '@effect/vitest';",
    ],
    invalid: [
      {
        name: 'aliased module from the barrel',
        code: "import { Array as Arr, Effect } from 'effect';",
        errors: [renamed],
      },
      {
        name: 'aliased module from a subpath barrel',
        code: "import { HttpClient as Client } from 'effect/http';",
        errors: [renamed],
      },
      {
        name: 'aliased type import',
        code: "import type { Record as Rec } from 'effect';",
        errors: [renamed],
      },
      {
        name: 'aliased function from a module',
        code: "import { pipe as flow } from 'effect/Function';",
        errors: [renamed],
      },
    ],
  },
);
