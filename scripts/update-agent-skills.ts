// Vendors the agent skills sync writes into
// packages/cli/src/generators/skills/skills.gen.ts: Kit Langton's from his
// site, each file checked against the SHA-256 its index lists, and
// shoemaker-alchemy's, shoemaker-board's and shoemaker-wiki's from their
// skills folders. Also
// rewrites this repo's copies of Kit's.
//
//   bun scripts/update-agent-skills.ts
//
// `bun run update:generated-versions` runs it too.
import { Effect } from 'effect';
import { Command } from 'effect/cli';

import { vendorAgentSkills } from './lib/agent-skills.ts';
import { runScript } from './lib/run.ts';

const updateSkills = Command.make('update-agent-skills', {}, () =>
  Effect.asVoid(vendorAgentSkills),
).pipe(
  Command.withDescription(
    "Vendor Kit Langton's and the packages' agent skills",
  ),
);

updateSkills.pipe(Command.run({ version: '0.0.0' }), runScript);
