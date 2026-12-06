# 0001: Custom Zero-Stall JSX Reconciler and Reactive Signals

Status: accepted

We built a dedicated JSX runtime and lightweight Fiber reconciler (`mochijs/jsx-runtime`) paired with lock-free `Signal<T>` values instead of wrapping `react-dom` or `react-reconciler` as a runtime dependency.

## Context & Trade-offs

- **Considered Options:** `react-reconciler` over React 19, `pixi-react`-style wrappers, or a custom zero-dependency JSX reconciler.
- **Why Custom Reconciler + Signals:** React DOM reconciliation inside 60–120 FPS frame callbacks causes garbage-collection pauses and couples users to React reconciler internal version skew. A dedicated fiber host lets us enforce **Structural State vs Transient Frame State** at both runtime (`DiagnosticsBus` warning/error if `useState` setter runs during a `useFrame` tick) and static analysis (`@mochi/eslint-plugin`), inject `__source` file/line debug coordinates via `jsx-dev-runtime`, keep core bundle size tiny, and share identical JSX semantics across canvas nodes and `<Hud>` DOM nodes.
- **Consequences:** Third-party React-only component libraries are not directly mounted inside `<World>` scene subtrees; `<Hud>` renders standard intrinsic HTML/DOM elements and Mochi plugin components natively.
