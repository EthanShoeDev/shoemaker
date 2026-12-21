import plugin from '../src/log-event-name.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect = "import { Effect, LogLevel } from 'effect';\n";

tester.run('effect-logs/log-event-name', ruleOf(plugin, 'log-event-name'), {
  valid: [
    {
      name: 'an event name',
      code: `${effect}export const x = Effect.log('auth.account_created');`,
    },
    {
      name: 'an event name, a cause and fields',
      code: `${effect}export const x = Effect.logError('flags.store_unavailable', cause).pipe(Effect.annotateLogs({ key }));`,
    },
    {
      name: 'logWithLevel names its event after the level',
      code: `${effect}export const x = Effect.logWithLevel(LogLevel.Info, 'shell.secrets_loaded');`,
    },
    {
      name: 'a log not from effect',
      code: "export const x = logger.logError('Something broke');",
    },
  ],
  invalid: [
    {
      name: 'a sentence',
      code: `${effect}export const x = Effect.logError('The store could not answer.');`,
      errors: [{ messageId: 'sentence' }],
    },
    {
      name: 'one word, no area',
      code: `${effect}export const x = Effect.log('started');`,
      errors: [{ messageId: 'sentence' }],
    },
    {
      name: 'capitals',
      code: `${effect}export const x = Effect.logInfo('Shell.SecretsLoaded');`,
      errors: [{ messageId: 'sentence' }],
    },
    {
      name: 'a template',
      code: `${effect}export const x = Effect.logInfo(\`Loaded \${count} values\`);`,
      errors: [{ messageId: 'computed' }],
    },
    {
      name: 'a variable',
      code: `${effect}export const x = (message: string) => Effect.logError(message);`,
      errors: [{ messageId: 'computed' }],
    },
    {
      name: 'no message',
      code: `${effect}export const x = Effect.log();`,
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'passed as a function',
      code: `${effect}export const x = load.pipe(Effect.tapError(Effect.logError));`,
      errors: [{ messageId: 'unnamed' }],
    },
    {
      name: 'imported by name',
      code: "import { logDebug } from 'effect/Effect';\nexport const x = logDebug('Running a command');",
      errors: [{ messageId: 'sentence' }],
    },
  ],
});
