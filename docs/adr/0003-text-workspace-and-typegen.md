# 0003: Text-First Project Format and Generated `@mochi/workspace` Types

Status: accepted

All Mochi project configuration, scenes, assets indexes, and plugin declarations live in diffable text files (`.tsx`, `.ts`, `.json`), and `@mochi/typegen` compiles asset/scene symbols into `.mochi/workspace.ts` and `.mochi/workspace.json` rather than binary project databases.

## Context & Trade-offs

- **Considered Options:** Opaque binary/SQLite studio project files, TypeScript language-service-only virtual files, or generated `.mochi/workspace.ts` mapped in `tsconfig.json`.
- **Why Generated Text Artifacts:** Standard `tsc`, Vite, Vitest, VS Code IntelliSense, and AI coding assistants all consume a real TypeScript file (`@mochi/workspace` path alias) natively with sub-150ms incremental rebuilds, full Go-to-Definition, compile-time checks, and clean git diffs.
- **Consequences:** Users and tools treat `.mochi/` as generated output (safe to regenerate anytime via `mochi typegen`) while source assets and scenes remain 100% human- and AI-readable.
