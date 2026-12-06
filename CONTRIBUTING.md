# Contributing to MochiJS

Thank you for contributing to **MochiJS**! Whether you are fixing a bug, adding a starter template, sharpening documentation, or publishing a Mochi Hub plugin, this guide keeps contributions clean, predictable, and enjoyable.

## Prerequisites

- **Node.js** `>= 22.13.0` (tested on Node 22 & 24)
- **pnpm** `>= 10.0.0` (`corepack enable` or `npm i -g pnpm`)
- **VS Code** (recommended with ESLint & Prettier extensions)
- **Gortex CLI** _(optional, recommended for fast code-graph exploration)_: see [docs/ai-workflow.md](./docs/ai-workflow.md)

## Quick Local Setup

```bash
git clone https://github.com/devnadeemashraf/mochijs.git
cd mochijs
pnpm install
pnpm verify
```

`pnpm verify` builds all workspace packages and verifies TypeScript (`tsc --noEmit`), ESLint (`@mochi/eslint-plugin`), Prettier, Vitest suites, and the end-to-end CLI/Studio loop (`scripts/verify-e2e.mjs`).

## The 10-Step Contribution Loop

Follow the same disciplined loop outlined in [AGENTS.md](./AGENTS.md):

1. Clarify the requirement, constraints, and non-goals first.
2. Frame the module, deep public interface, and adapter seam (check [docs/architecture.md](./docs/architecture.md)).
3. Audit edge cases and invariants (Windows subprocess safety, strict state separation, path guards) before writing code.
4. Write a failing test at the public module boundary covering nominal, boundary, and error paths.
5. Cross-check [CODING_STANDARDS.md](./CODING_STANDARDS.md) and [GLOSSARY.md](./GLOSSARY.md).
6. Implement the minimal cohesive fix or slice with strict typing and `MochiError` diagnostics.
7. Run `pnpm verify` and confirm exit `0`.
8. Audit both Standards (clean modularity, zero duplication) and Spec alignment.
9. Refactor any rough edges and re-verify cleanly.
10. Update [HANDBOOK.md](./HANDBOOK.md), [docs/handbook/README.md](./docs/handbook/README.md), and [CHANGELOG.md](./CHANGELOG.md).

## Commit Messages & Releases

This repository uses **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `ci:`) to drive automated SemVer bumps, changelog generation, and GitHub Releases via Release Please.

## Submitting Community Plugins

Community plugins live as standard npm packages with a `mochi-plugin.json` manifest (see [Plugin Authoring Guide](./docs/plugin-authoring.md)). Open an issue using the **Community Plugin Submission** template to propose adding a plugin to **Mochi Hub**.

## Code of Conduct & Support

- Review and uphold [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
- For vulnerability reports, read [SECURITY.md](./SECURITY.md).
- For usage questions, see [SUPPORT.md](./SUPPORT.md).
