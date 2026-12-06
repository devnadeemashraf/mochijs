## Summary

<!-- Describe what changed and why. Reference any related issue or ADR. -->

## Architectural & Design Check

- [ ] Adheres to canonical terminology in [GLOSSARY.md](../GLOSSARY.md)
- [ ] Preserves strict separation between Structural State and Transient Frame State (`Signal`)
- [ ] Cross-seam I/O injected via port interfaces (no un-mockable globals in simulation logic)
- [ ] Includes prescriptive `MochiError` codes/hints for failure paths
- [ ] Tests added at public module interfaces (red → green)

## Verification

- [ ] `pnpm verify` passes cleanly (`build`, `typecheck`, `lint`, `format:check`, `test`, `test:e2e`)
