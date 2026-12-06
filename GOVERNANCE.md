# Governance

**MochiJS** is an open-source MIT project committed to clear architectural invariants, welcoming contribution loops, and predictable releases.

## Roles

- **Contributors:** Anyone opening issues, improving docs/Handbook pages, submitting bug fixes, features, starter templates, or Hub plugins.
- **Maintainers:** Core stewards listed in [CODEOWNERS](./CODEOWNERS) responsible for enforcing the Package Dependency DAG, triaging issues, reviewing PRs against [AGENTS.md](./AGENTS.md) & [CODING_STANDARDS.md](./CODING_STANDARDS.md), and approving Architecture Decision Records (`docs/adr/`).

## Decision Process

1. **Bug fixes & vertical slices:** Open a scoped PR with a failing-first test (`vitest run`) and confirm `pnpm verify` exits `0`.
2. **Public API, reconciler, or port seam changes:** Open a feature proposal or lightweight RFC / ADR under `docs/adr/` explaining tradeoffs, invariants preserved, and migration impact before implementation.
3. **Community plugins:** Follow [docs/plugin-authoring.md](./docs/plugin-authoring.md) and submit via the **Community Plugin Submission** issue template with declared `mochi-plugin.json` permissions.
