# 0002: Ports and Adapters at Engine System Seams

Status: accepted

The `Engine` places explicit interfaces (`ClockAdapter`, `RenderBackend`, `InputAdapter`, `OverlayAdapter`, and `HubRegistry`) at every browser, filesystem, clock, and network seam instead of instantiating browser globals (`requestAnimationFrame`, `WebGL2RenderingContext`, `window`, `fetch`) inside core logic.

## Context & Trade-offs

- **Considered Options:** Direct DOM/WebGL calls guarded by `typeof window !== 'undefined'`, or injected port interfaces with concrete production + deterministic adapters.
- **Why Ports & Adapters:** Every major subsystem varies across at least two real adapters: `BrowserRafClock` vs `ManualClock` (used by BOTH deterministic tests AND DevTools pause/step-1-frame debugging), `WebGL2RenderBackend` -> `Canvas2DRenderBackend` -> `HeadlessRenderBackend` (used by Node tests and MCP playtest snapshots), and `LocalCatalogAdapter` vs `HttpRegistryAdapter` in `@mochi/hub`.
- **Consequences:** All tests exercise the real `Engine` and `Reconciler` across public seams with zero mock pollution of internals.
