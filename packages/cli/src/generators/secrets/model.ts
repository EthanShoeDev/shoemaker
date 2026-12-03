// Environment variables generators contribute so turbo's pass-through env
// list lets them reach tasks without keying the build cache.

export interface EnvVar {
  // SCREAMING_SNAKE name, matching the process env and Effect `Config` key.
  readonly key: string;
  readonly description: string;
}
