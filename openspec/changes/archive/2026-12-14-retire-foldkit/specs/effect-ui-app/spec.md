# Spec Delta

## REMOVED Requirements

### Requirement: Foldkit is retired
**Reason**: Shoemaker is an Effect UI family; a dedicated error and adopt rule kept a retired framework alive in the CLI. A `foldkit` kind now fails as any unknown kind does, and adopt treats a Foldkit app as any framework it doesn't generate.
**Migration**: A repo with a `foldkit` app ports it to `effect-ui` by the numbered steps in the `shoemaker` CHANGELOG (the release that added Effect UI) before taking the release that carries this change.
