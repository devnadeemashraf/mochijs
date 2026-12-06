# Coding Standards

These standards apply across all packages in `mochi-js` and are enforced by TypeScript, ESLint, Prettier, and code reviews.

## 1. TypeScript & Module Discipline

- **Strict Typing**: `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: false` (or explicit `| undefined`), `isolatedModules: true`. Never use `any` in production or test code; use `unknown` and narrow with runtime guards.
- **Deep Modules**: Keep exported surfaces minimal and cohesive. Prefer 1–3 high-leverage entry points over bags of micro-helpers. Hide internal state and helpers behind package `exports` (`src/index.ts`).
- **Return Results, Inject I/O**: Pure simulation, path, collision, validation, and type-generation logic must return typed data structures and accept external dependencies (`fs`, `clock`, `fetch`, `registry`) via parameters.
- **Early Returns & Flat Control Flow**: Avoid deep `if/else` ladders. Validate preconditions first and return early.
- **Comments Explain Why**: Write concise JSDoc on every exported symbol (`interface`, `type`, `function`, `class`) to power VS Code hover docs and `llms.txt` generation. Inline comments explain non-obvious invariants or browser quirks, never line-by-line narration.

## 2. Error Handling & Debuggability

- Never swallow errors silently or throw raw strings (`throw "failed"`).
- Throw `MochiError` (or package subclass) with:
  - `code`: e.g. `MOCHI_E101_DUPLICATE_SCENE_ID`
  - `message`: exact failure context
  - `hint`: concrete remediation command or code snippet
  - `cause`: original error when wrapping
- Emit structured events to `DiagnosticsBus` at lifecycle transitions (`engine:start`, `reconciler:commit`, `hmr:update`, `plugin:loaded`, `plugin:error`, `frame:budget-exceeded`).

## 3. Reconciler & Frame Loop Discipline

- Never mutate structural component state (`setState`) during `useFrame`. Update `Signal<T>` or `useRef` instead.
- Never allocate new arrays/objects inside hot render loops when updating transient transforms; reuse typed buffers/pools where practical.
- Always guard resource lifetimes (`dispose()` cleans up event listeners, RAF timers, WebGL buffers, and file watchers).

## 4. Testing Rules

- Test observable behavior at public module seams (`createEngine`, `generateWorkspaceIndex`, `createMochiProject`, `searchHubPlugins`).
- Use independent known literals in assertions—never recompute expected results using production formulas.
- Never test private functions directly or assert mock call counts for internal collaborators.
- Every bug fix begins with a failing regression test reproducing the exact scenario.

## 5. Git & Open-Source Hygiene

- Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `ci:`).
- Keep PRs scoped cleanly to one vertical slice or fix, with matching tests and docs updates.
