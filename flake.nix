{
  description = "shoemaker: shared tooling and the shoemaker repo scaffolder";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixpkgs-unstable";

  outputs = {nixpkgs, ...}: let
    # nixpkgs still ships bun 1.3.x, so repoint the prebuilt release archives
    # at 1.5.0 to match `packageManager` and CI. bun ships binaries only, so
    # this is a src swap and nothing is compiled. Keep the three in lockstep.
    bunOverlay = _final: prev: {
      bun = prev.bun.overrideAttrs (finalAttrs: oldAttrs: {
        version = "1.5.0";
        __intentionallyOverridingVersion = true;
        passthru =
          oldAttrs.passthru
          // {
            sources = {
              "aarch64-darwin" = prev.fetchurl {
                url = "https://github.com/oven-sh/bun/releases/download/bun-v${finalAttrs.version}/bun-darwin-aarch64.zip";
                hash = "sha256-8ZTCyXwYzzseVbW+hrzG8x2PthThltomaYbfRAJ+bmc=";
              };
              "x86_64-darwin" = prev.fetchurl {
                url = "https://github.com/oven-sh/bun/releases/download/bun-v${finalAttrs.version}/bun-darwin-x64.zip";
                hash = "sha256-AvwRv4SuT8D/i2PnRPTiVZmidxCeFE9lsOL0kbyeKdU=";
              };
              "aarch64-linux" = prev.fetchurl {
                url = "https://github.com/oven-sh/bun/releases/download/bun-v${finalAttrs.version}/bun-linux-aarch64.zip";
                hash = "sha256-JPAjC8twdHz0iSAZeiK6TgV9Z2NjgaOnZLanf3Bi8Vk=";
              };
              "x86_64-linux" = prev.fetchurl {
                url = "https://github.com/oven-sh/bun/releases/download/bun-v${finalAttrs.version}/bun-linux-x64.zip";
                hash = "sha256-qIJw1DASw90L9B8Zd691OFHDg7F5yImuHbqCLENTO44=";
              };
            };
          };
      });
    };
    forAllSystems = function:
      nixpkgs.lib.genAttrs nixpkgs.lib.systems.flakeExposed (
        system:
          function (import nixpkgs {
            inherit system;
            overlays = [bunOverlay];
          })
      );
  in {
    formatter = forAllSystems (pkgs: pkgs.alejandra);

    devShells = forAllSystems (pkgs: {
      default = pkgs.mkShell {
        packages = with pkgs; [
          bun
          nodejs_24
          git
          gh
          alejandra
          # packages/admin's tests start a throwaway server from it.
          postgresql
          # The OpenSpec bun.lock pins, as the command its skills call.
          (writeShellScriptBin "openspec" ''
            root="$(git rev-parse --show-toplevel)" || exit 1
            exec "$root/node_modules/.bin/openspec" "$@"
          '')
        ];
        shellHook = ''
          export TZ=UTC
          # OpenSpec skills stay in the repo: ones in the home directory load in
          # every project. Upgrades come from shoemaker.
          export OPENSPEC_SKILLS_SCOPE=project
          export OPENSPEC_NO_UPDATE_CHECK=1
        '';
      };
    });
  };
}
