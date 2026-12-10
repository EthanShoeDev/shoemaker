// Every secret this repository's workflows read, which infra/github.run.ts sets
// from Infisical. scripts/check-actions-secrets.ts fails on a workflow that
// reads one not listed here (GITHUB_TOKEN aside: Actions makes it).
export const ACTIONS_SECRETS = ['RELEASE_TOKEN'] as const;
