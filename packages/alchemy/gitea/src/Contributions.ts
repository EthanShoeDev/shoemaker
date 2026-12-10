import * as Contributions from "alchemy/Contributions";

export default Contributions.make({
  name: "gitea",
  auth: Contributions.lazy(
    () => import("./AuthProvider.ts"),
    (module) => module.GiteaAuth,
  ),
});
