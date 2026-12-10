import { Credentials, normalizeBaseUrl } from "@distilled.cloud/forgejo";
import { lazyCredentials } from "alchemy/Auth/Resolve";
import * as Layer from "effect/Layer";
import { GITEA_AUTH_PROVIDER_NAME, type GiteaResolvedCredentials } from "./AuthProvider.ts";

export { Credentials } from "@distilled.cloud/forgejo";

/**
 * Credentials from `GITEA_URL` and `GITEA_TOKEN` when both are set, otherwise
 * from the selected alchemy profile.
 */
export const fromAuthProvider = () =>
  Layer.effect(
    Credentials,
    lazyCredentials<GiteaResolvedCredentials, never>()(
      GITEA_AUTH_PROVIDER_NAME,
      ({ url, token }) => ({ token, apiBaseUrl: normalizeBaseUrl(url) }),
    ),
  );
