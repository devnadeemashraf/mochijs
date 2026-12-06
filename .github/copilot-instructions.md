# GitHub Copilot Instructions — MochiJS

Follow [AGENTS.md](../../AGENTS.md) cleanly for all changes across `mochi-js`:

1. Adhere strictly to the **10-Step Frontier Core Loop** in [AGENTS.md](../../AGENTS.md) (understand constraints -> architect seams -> pre-audit -> failing edge/abuse tests first -> standards review -> implement -> `pnpm verify` -> dual-axis audit -> refactor -> update Handbook & summary).
2. Enforce exact canonical domain terms (`Engine`, `World`, `Scene`, `Entity`, `Signal`, `FrameClock`, `RenderBackend`, `DiagnosticsBus`, `HubRegistry`) from [GLOSSARY.md](../../GLOSSARY.md).
3. Never call structural `useState` setters inside `useFrame` callbacks; mutate `Signal`s instead.
4. Keep Mochi Studio (`@mochi/studio`) strictly a game editor (zero file tree / source code editor in Studio UI).
5. Always verify changes end-to-end with `pnpm verify` (`build`, `typecheck`, `lint`, `format:check`, `test`, `test:e2e`).
