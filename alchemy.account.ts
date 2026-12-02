import { Array as Arr, Option, String as Str } from 'effect';

// Never touch another Cloudflare account. Credentials come from the alchemy
// profile, and the state store is created before a Stack's body runs, so
// every stack calls this at import time, against the profile alchemy itself
// resolves: `--profile` (the infra:* scripts pass it), else ALCHEMY_PROFILE,
// else `default`.
//
// GitHub Actions of this repository is the one exception: alchemy reads no
// profile there. No workflow deploys these stacks today.
const PERSONAL_PROFILE = 'personal';
const REPOSITORY = 'EthanShoeDev/shoemaker';

const profileFlag = (args: ReadonlyArray<string>) =>
  Option.flatMap(
    Arr.findFirstIndex(
      args,
      (arg) => arg === '--profile' || Str.startsWith('--profile=')(arg),
    ),
    (at) =>
      args[at] === '--profile'
        ? Arr.get(args, at + 1)
        : Option.some(Str.slice('--profile='.length)(args[at] ?? '')),
  );

// Why alchemy must not run with this environment and arguments, if it must not.
export const accountRefusal = (
  env: Readonly<Record<string, string | undefined>>,
  args: ReadonlyArray<string>,
) => {
  if (
    env.CI === 'true' &&
    env.GITHUB_ACTIONS === 'true' &&
    env.GITHUB_REPOSITORY === REPOSITORY
  ) {
    return Option.none();
  }
  const profile = Option.getOrElse(profileFlag(args), () =>
    env.ALCHEMY_PROFILE === undefined || env.ALCHEMY_PROFILE === ''
      ? 'default'
      : env.ALCHEMY_PROFILE,
  );
  return profile === PERSONAL_PROFILE
    ? Option.none()
    : Option.some(
        `Refusing to run: alchemy would use profile '${profile}', expected '${PERSONAL_PROFILE}' (the personal Cloudflare account). Run through the infra:* scripts, which pass --profile ${PERSONAL_PROFILE}.`,
      );
};

/** Throws unless alchemy will deploy with the personal Cloudflare account. */
export const refuseOtherAccounts = () => {
  const refusal = accountRefusal(process.env, process.argv);
  if (Option.isSome(refusal)) throw new Error(refusal.value);
};
