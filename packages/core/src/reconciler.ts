import { MochiError, type SourceLocation } from '@mochi/plugin-sdk';
import type { DiagnosticsBus } from './diagnostics.js';
import { type MochiChild, type MochiElement, Fragment, isMochiElement } from './jsx.js';
import type {
  AudioAdapter,
  EngineControl,
  InputAdapter,
  OverlayChild,
  OverlayVNode,
} from './ports.js';
import { HOST_TAGS, type SceneGraphNode, isHostTag } from './scene-graph.js';
import { type ReadonlySignal, type Signal, createSignal, isSignal } from './signals.js';

/** Callback executed once per simulation frame inside `useFrame`. */
export type FrameCallback = (dt: number, elapsed: number, frameCount: number) => void;

/** Scene navigation controller returned by {@link useScene}. */
export interface SceneController {
  readonly current: string;
  transitionTo(sceneName: string): void;
}

/** Engine runtime services wired into the reconciler. */
export interface ReconcilerServices {
  readonly diagnostics: DiagnosticsBus;
  readonly input: InputAdapter;
  readonly audio: AudioAdapter;
  readonly engineControl: EngineControl;
  readonly isInFrameTick: () => boolean;
  readonly schedulePostFrame: (task: () => void) => void;
  readonly onCommit: (roots: SceneGraphNode[], commitDurationMs: number) => void;
}

/** React-compatible context object created by {@link createContext}. */
export interface MochiContext<T> {
  readonly id: symbol;
  readonly defaultValue: T;
  readonly Provider: (props: { value: T; children?: MochiChild }) => MochiElement;
}

const PROVIDER_TYPE = Symbol.for('mochi.context.provider');

interface ProviderProps<T> {
  value?: T;
  children?: MochiChild;
  __context?: MochiContext<T>;
}

/** Creates a dependency-injection context readable via {@link useContext}. */
export function createContext<T>(defaultValue: T): MochiContext<T> {
  const id = Symbol('mochi.context');
  const ctx: MochiContext<T> = {
    id,
    defaultValue,
    Provider: (props: { value: T; children?: MochiChild }) => ({
      $$mochi: true,
      type: PROVIDER_TYPE as unknown as string,
      props: { ...props, __context: ctx },
    }),
  };
  return ctx;
}

/** Context holding the current World's scene navigation controller. */
export const SceneControllerContext = createContext<SceneController>({
  current: 'default',
  transitionTo: () => {},
});

/** Context indicating whether a component is mounted inside `<Hud>`. */
export const HudContext = createContext<boolean>(false);

type HookSlot =
  | { kind: 'state'; value: unknown }
  | { kind: 'ref'; ref: { current: unknown } }
  | { kind: 'memo'; value: unknown; deps: readonly unknown[] | undefined }
  | { kind: 'signal'; signal: Signal<unknown> }
  | {
      kind: 'effect';
      deps: readonly unknown[] | undefined;
      create: () => void | (() => void);
      cleanup: (() => void) | undefined;
      dirty: boolean;
    }
  | { kind: 'frame'; callback: FrameCallback };

interface Fiber {
  id: number;
  type: unknown;
  key: string | number | undefined;
  props: Record<string, unknown>;
  source: SourceLocation | undefined;
  parent: Fiber | undefined;
  children: Fiber[];
  hooks: HookSlot[];
  contextMap: Map<symbol, unknown>;
  sceneNode: SceneGraphNode | undefined;
  overlayChild: OverlayChild | undefined;
  disposed: boolean;
}

function depsChanged(
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

function flattenChildren(
  input: unknown,
  out: Array<MochiElement | string | number | ReadonlySignal<unknown>>,
): void {
  if (input === null || input === undefined || typeof input === 'boolean') return;
  if (Array.isArray(input)) {
    for (const item of input) flattenChildren(item, out);
    return;
  }
  if (
    isMochiElement(input) ||
    typeof input === 'string' ||
    typeof input === 'number' ||
    isSignal(input)
  ) {
    out.push(input);
  }
}

let activeReconciler: MochiReconciler | undefined;
let activeFiber: Fiber | undefined;
let activeHookIndex = 0;

function setActiveHookContext(
  reconciler: MochiReconciler | undefined,
  fiber: Fiber | undefined,
  hookIndex: number,
): void {
  activeReconciler = reconciler;
  activeFiber = fiber;
  activeHookIndex = hookIndex;
}

function requireActiveFiber(hookName: string): {
  reconciler: MochiReconciler;
  fiber: Fiber;
} {
  if (!activeReconciler || !activeFiber) {
    throw new MochiError({
      code: 'MOCHI_E203_HOOK_OUTSIDE_COMPONENT',
      message: `${hookName}() must be called inside a Mochi component render function.`,
      hint: 'Move the hook call inside your component body before the JSX return statement.',
    });
  }
  return { reconciler: activeReconciler, fiber: activeFiber };
}

function requireActiveHookContext(hookName: string): {
  reconciler: MochiReconciler;
  fiber: Fiber;
  index: number;
} {
  const { reconciler, fiber } = requireActiveFiber(hookName);
  const index = activeHookIndex++;
  return { reconciler, fiber, index };
}

/**
 * Structural component state hook.
 * Mutating this inside `useFrame()` emits `MOCHI_E201_STRUCTURAL_STATE_IN_FRAME`;
 * use {@link useSignal} for per-frame continuous state.
 */
export function useState<T>(
  initialValue: T | (() => T),
): [T, (next: T | ((prev: T) => T)) => void] {
  const { reconciler, fiber, index } = requireActiveHookContext('useState');
  let slot = fiber.hooks[index];
  if (!slot || slot.kind !== 'state') {
    const value = typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
    slot = { kind: 'state', value };
    fiber.hooks[index] = slot;
  }

  const setter = (next: T | ((prev: T) => T)): void => {
    if (fiber.disposed) return;
    if (reconciler.services.isInFrameTick()) {
      const fnName =
        typeof fiber.type === 'function' && fiber.type.name
          ? fiber.type.name
          : 'AnonymousComponent';
      reconciler.services.diagnostics.emit({
        severity: 'error',
        category: 'reconciler',
        code: 'MOCHI_E201_STRUCTURAL_STATE_IN_FRAME',
        message: `Called useState setter inside useFrame() in <${fnName}>, which triggers structural re-renders per frame.`,
        hint: 'Replace useState() with useSignal() for values updated inside useFrame() (positions, timers, animation phases).',
        ...(fiber.source !== undefined ? { location: fiber.source } : {}),
      });
    }

    const prevValue = slot.value as T;
    const computedNext = typeof next === 'function' ? (next as (prev: T) => T)(prevValue) : next;
    if (Object.is(prevValue, computedNext)) return;
    slot.value = computedNext;
    reconciler.markDirty(fiber);
  };

  return [slot.value as T, setter];
}

/** Mutable reference preserved across structural renders without triggering re-renders. */
export function useRef<T>(initialValue: T): { current: T } {
  const { fiber, index } = requireActiveHookContext('useRef');
  let slot = fiber.hooks[index];
  if (!slot || slot.kind !== 'ref') {
    slot = { kind: 'ref', ref: { current: initialValue } };
    fiber.hooks[index] = slot;
  }
  return slot.ref as { current: T };
}

/** Memoizes a derived value between structural renders. */
export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T {
  const { fiber, index } = requireActiveHookContext('useMemo');
  const existing = fiber.hooks[index];
  if (existing && existing.kind === 'memo' && !depsChanged(existing.deps, deps)) {
    return existing.value as T;
  }
  const value = factory();
  fiber.hooks[index] = { kind: 'memo', value, deps };
  return value;
}

/** Memoizes a callback function between structural renders. */
export function useCallback<T extends (...args: never[]) => unknown>(
  fn: T,
  deps: readonly unknown[],
): T {
  return useMemo(() => fn, deps);
}

/** Registers a lifecycle side effect and optional cleanup executed on commit/unmount. */
export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void {
  const { fiber, index } = requireActiveHookContext('useEffect');
  const existing = fiber.hooks[index];
  if (!existing || existing.kind !== 'effect') {
    fiber.hooks[index] = {
      kind: 'effect',
      deps,
      create: effect,
      cleanup: undefined,
      dirty: true,
    };
    return;
  }
  existing.create = effect;
  if (depsChanged(existing.deps, deps)) {
    existing.deps = deps;
    existing.dirty = true;
  }
}

/** Creates a zero-stall reactive {@link Signal} scoped to the mounted component lifetime. */
export function useSignal<T>(initialValue: T): Signal<T> {
  const { fiber, index } = requireActiveHookContext('useSignal');
  let slot = fiber.hooks[index];
  if (!slot || slot.kind !== 'signal') {
    slot = { kind: 'signal', signal: createSignal<unknown>(initialValue) };
    fiber.hooks[index] = slot;
  }
  return slot.signal as Signal<T>;
}

/** Subscribes a callback to the engine simulation loop `(dt, elapsed, frameCount)`. */
export function useFrame(callback: FrameCallback): void {
  const { fiber, index } = requireActiveHookContext('useFrame');
  let slot = fiber.hooks[index];
  if (!slot || slot.kind !== 'frame') {
    slot = { kind: 'frame', callback };
    fiber.hooks[index] = slot;
  } else {
    slot.callback = callback;
  }
}

/** Reads a {@link MochiContext} value provided by an ancestor component. */
export function useContext<T>(context: MochiContext<T>): T {
  const { fiber } = requireActiveFiber('useContext');
  let cursor: Fiber | undefined = fiber.parent;
  while (cursor) {
    if (cursor.contextMap.has(context.id)) {
      return cursor.contextMap.get(context.id) as T;
    }
    cursor = cursor.parent;
  }
  return context.defaultValue;
}

/** Returns the active {@link InputAdapter} for keyboard and pointer polling. */
export function useInput(): InputAdapter {
  const { reconciler } = requireActiveFiber('useInput');
  return reconciler.services.input;
}

/** Returns the active {@link AudioAdapter} for music, SFX, and mute controls. */
export function useAudio(): AudioAdapter {
  const { reconciler } = requireActiveFiber('useAudio');
  return reconciler.services.audio;
}

/** Returns the active {@link EngineControl} handle for pause/resume/stepping/gizmos. */
export function useEngine(): EngineControl {
  const { reconciler } = requireActiveFiber('useEngine');
  return reconciler.services.engineControl;
}

/** Returns the engine's {@link DiagnosticsBus}. */
export function useDiagnostics(): DiagnosticsBus {
  const { reconciler } = requireActiveFiber('useDiagnostics');
  return reconciler.services.diagnostics;
}

/** Returns the active {@link SceneController} from `<World>`. */
export function useScene(): SceneController {
  return useContext(SceneControllerContext);
}

/** Schedules a structural callback safely after the current simulation tick completes. */
export function usePostFrameScheduler(): (task: () => void) => void {
  const { reconciler } = requireActiveFiber('usePostFrameScheduler');
  return reconciler.services.schedulePostFrame;
}

function findNearestSource(fiber: Fiber | undefined): SourceLocation | undefined {
  let cursor = fiber;
  while (cursor) {
    if (cursor.source) return cursor.source;
    cursor = cursor.parent;
  }
  return undefined;
}

function isCompatibleElementType(
  oldType: unknown,
  nextType: unknown,
  isHotUpdate: boolean,
): boolean {
  if (oldType === nextType) return true;
  if (
    isHotUpdate &&
    typeof oldType === 'function' &&
    typeof nextType === 'function' &&
    oldType.name.length > 0 &&
    oldType.name === nextType.name
  ) {
    return true;
  }
  return false;
}

/**
 * Deterministic declarative JSX reconciler mapping components to {@link SceneGraphNode}
 * and `<Hud>` overlay trees while tracking structural commits and frame callbacks.
 */
export class MochiReconciler {
  readonly services: ReconcilerServices;
  private nextId = 1;
  private rootFiber: Fiber | undefined;
  private readonly dirtyFibers = new Set<Fiber>();
  private microtaskScheduled = false;
  private pendingEffects: Array<{ fiber: Fiber; slot: Extract<HookSlot, { kind: 'effect' }> }> = [];
  private structuralCommits = 0;

  constructor(services: ReconcilerServices) {
    this.services = services;
  }

  /** Mounts or replaces the root JSX element tree synchronously. */
  mount(element: MochiElement): void {
    this.unmount();
    this.rootFiber = this.createFiber(element, undefined);
    this.renderSubtree(this.rootFiber, element, false);
    this.commitTree();
  }

  /** Updates the scene tree for Vite HMR, preserving compatible component hook state. */
  hotUpdate(element: MochiElement): void {
    const start = performance.now();
    if (
      this.rootFiber &&
      this.rootFiber.key === element.key &&
      isCompatibleElementType(this.rootFiber.type, element.type, true)
    ) {
      this.rootFiber.type = element.type;
      this.renderSubtree(this.rootFiber, element, true);
    } else {
      if (this.rootFiber) {
        this.unmountFiber(this.rootFiber);
      }
      this.rootFiber = this.createFiber(element, undefined);
      this.renderSubtree(this.rootFiber, element, false);
    }
    this.commitTree(start);
    this.services.diagnostics.emit({
      severity: 'info',
      category: 'hmr',
      code: 'MOCHI_I102_HMR_UPDATED',
      message: 'Hot-updated Mochi scene tree while preserving runtime Signal/hook state.',
    });
  }

  /** Marks a stateful component fiber dirty and schedules reconciliation. */
  markDirty(fiber: Fiber): void {
    this.dirtyFibers.add(fiber);
    if (!this.microtaskScheduled) {
      this.microtaskScheduled = true;
      queueMicrotask(() => {
        this.flush();
      });
    }
  }

  /** Flushes any pending structural component updates synchronously. */
  flush(): boolean {
    this.microtaskScheduled = false;
    if (this.dirtyFibers.size === 0 || !this.rootFiber) return false;

    const start = performance.now();
    const toUpdate = [...this.dirtyFibers];
    this.dirtyFibers.clear();

    for (const fiber of toUpdate) {
      if (fiber.disposed) continue;
      if (typeof fiber.type === 'function') {
        this.renderFunctionFiber(fiber, fiber.props, false);
      }
    }

    this.commitTree(start);
    return true;
  }

  /** Returns active frame callbacks from currently mounted components in tree order. */
  collectFrameCallbacks(): FrameCallback[] {
    const callbacks: FrameCallback[] = [];
    const walk = (fiber: Fiber | undefined): void => {
      if (!fiber || fiber.disposed) return;
      for (const hook of fiber.hooks) {
        if (hook.kind === 'frame') {
          callbacks.push(hook.callback);
        }
      }
      for (const child of fiber.children) {
        walk(child);
      }
    };
    walk(this.rootFiber);
    return callbacks;
  }

  /** Returns current materialized scene graph root nodes. */
  getSceneRoots(): SceneGraphNode[] {
    if (!this.rootFiber) return [];
    return this.collectSceneNodes(this.rootFiber);
  }

  /** Returns total number of structural reconciler commits performed. */
  getStructuralCommitCount(): number {
    return this.structuralCommits;
  }

  /** Unmounts the entire tree and executes all effect cleanups. */
  unmount(): void {
    this.dirtyFibers.clear();
    this.pendingEffects = [];
    if (this.rootFiber) {
      this.unmountFiber(this.rootFiber);
      this.rootFiber = undefined;
    }
  }

  private createFiber(element: MochiElement, parent: Fiber | undefined): Fiber {
    return {
      id: this.nextId++,
      type: element.type,
      key: element.key,
      props: element.props,
      source: element.source,
      parent,
      children: [],
      hooks: [],
      contextMap: new Map(),
      sceneNode: undefined,
      overlayChild: undefined,
      disposed: false,
    };
  }

  private renderSubtree(fiber: Fiber, element: MochiElement, isHotUpdate: boolean): void {
    fiber.type = element.type;
    fiber.props = element.props;
    fiber.source = element.source;

    if (typeof element.type === 'function') {
      this.renderFunctionFiber(fiber, element.props, isHotUpdate);
      return;
    }

    if (element.type === Fragment) {
      this.reconcileChildList(
        fiber,
        element.props['children'],
        this.isOverlayFiber(fiber),
        isHotUpdate,
      );
      return;
    }

    if ((element.type as unknown) === PROVIDER_TYPE) {
      const p: ProviderProps<unknown> = element.props;
      if (p.__context) {
        fiber.contextMap.set(p.__context.id, p.value);
      }
      this.reconcileChildList(fiber, p.children, this.isOverlayFiber(fiber), isHotUpdate);
      return;
    }

    if (isHostTag(element.type)) {
      const isHudHost = element.type === HOST_TAGS.hud;
      this.reconcileChildList(fiber, element.props['children'], isHudHost, isHotUpdate);
      const childSceneNodes = this.collectChildSceneNodes(fiber);
      const overlayChildren = isHudHost ? this.collectChildOverlayNodes(fiber) : [];
      const effectiveSource = findNearestSource(fiber);
      fiber.sceneNode = {
        id: fiber.id,
        tag: element.type,
        props: element.props,
        ...(effectiveSource !== undefined ? { source: effectiveSource } : {}),
        children: childSceneNodes,
        overlayChildren,
      };
      this.syncHostNodesUpward(fiber.parent);
      return;
    }

    // HTML/DOM element inside <Hud>
    if (typeof element.type === 'string') {
      this.reconcileChildList(fiber, element.props['children'], true, isHotUpdate);
      const overlayVNode: OverlayVNode = {
        tag: element.type,
        props: element.props,
        children: this.collectChildOverlayNodes(fiber),
      };
      fiber.overlayChild = overlayVNode;
      this.syncHostNodesUpward(fiber.parent);
    }
  }

  private renderFunctionFiber(
    fiber: Fiber,
    props: Record<string, unknown>,
    isHotUpdate: boolean,
  ): void {
    const prevReconciler = activeReconciler;
    const prevFiber = activeFiber;
    const prevIndex = activeHookIndex;

    setActiveHookContext(this, fiber, 0);

    let rendered: MochiChild;
    try {
      const fn = fiber.type as (p: Record<string, unknown>) => MochiChild;
      rendered = fn(props);
      if (fiber.hooks.length > activeHookIndex) {
        for (let i = activeHookIndex; i < fiber.hooks.length; i++) {
          const stale = fiber.hooks[i];
          if (stale?.kind === 'effect' && stale.cleanup) {
            stale.cleanup();
          }
        }
        fiber.hooks.length = activeHookIndex;
      }
    } finally {
      setActiveHookContext(prevReconciler, prevFiber, prevIndex);
    }

    for (const slot of fiber.hooks) {
      if (slot.kind === 'effect' && slot.dirty) {
        this.pendingEffects.push({ fiber, slot });
      }
    }

    this.reconcileChildList(fiber, rendered, this.isOverlayFiber(fiber), isHotUpdate);
  }

  private isOverlayFiber(fiber: Fiber | undefined): boolean {
    let cursor = fiber;
    while (cursor) {
      if (cursor.type === HOST_TAGS.hud) return true;
      cursor = cursor.parent;
    }
    return false;
  }

  private reconcileChildList(
    parent: Fiber,
    rawChildren: unknown,
    insideHud: boolean,
    isHotUpdate: boolean,
  ): void {
    const flat: Array<MochiElement | string | number | ReadonlySignal<unknown>> = [];
    flattenChildren(rawChildren, flat);

    const oldChildren = parent.children;
    const usedOld = new Set<number>();
    const nextChildren: Fiber[] = [];

    for (let i = 0; i < flat.length; i++) {
      const child = flat[i]!;
      if (!isMochiElement(child)) {
        if (!insideHud) continue;
        // Text / Signal primitive child inside <Hud>
        const textFiber: Fiber = {
          id: this.nextId++,
          type: '#text',
          key: undefined,
          props: { value: child },
          source: undefined,
          parent,
          children: [],
          hooks: [],
          contextMap: new Map(),
          sceneNode: undefined,
          overlayChild: child as OverlayChild,
          disposed: false,
        };
        nextChildren.push(textFiber);
        continue;
      }

      let matchIdx = -1;
      if (child.key !== undefined) {
        matchIdx = oldChildren.findIndex(
          (old, idx) =>
            !usedOld.has(idx) &&
            old.key === child.key &&
            isCompatibleElementType(old.type, child.type, isHotUpdate),
        );
      } else {
        const candidate = oldChildren[i];
        if (
          candidate &&
          !usedOld.has(i) &&
          candidate.key === undefined &&
          isCompatibleElementType(candidate.type, child.type, isHotUpdate)
        ) {
          matchIdx = i;
        }
      }

      if (matchIdx !== -1) {
        usedOld.add(matchIdx);
        const reused = oldChildren[matchIdx]!;
        this.renderSubtree(reused, child, isHotUpdate);
        nextChildren.push(reused);
      } else {
        const created = this.createFiber(child, parent);
        this.renderSubtree(created, child, isHotUpdate);
        nextChildren.push(created);
      }
    }

    for (let idx = 0; idx < oldChildren.length; idx++) {
      if (!usedOld.has(idx)) {
        this.unmountFiber(oldChildren[idx]!);
      }
    }

    parent.children = nextChildren;
    this.syncHostNodesUpward(parent);
  }

  private syncHostNodesUpward(fiber: Fiber | undefined): void {
    let cursor: Fiber | undefined = fiber;
    while (cursor) {
      if (isHostTag(cursor.type) && cursor.sceneNode) {
        const isHudHost = cursor.type === HOST_TAGS.hud;
        cursor.sceneNode = {
          ...cursor.sceneNode,
          props: cursor.props,
          children: this.collectChildSceneNodes(cursor),
          overlayChildren: isHudHost ? this.collectChildOverlayNodes(cursor) : [],
        };
      } else if (typeof cursor.type === 'string' && !isHostTag(cursor.type)) {
        cursor.overlayChild = {
          tag: cursor.type,
          props: cursor.props,
          children: this.collectChildOverlayNodes(cursor),
        };
      }
      cursor = cursor.parent;
    }
  }

  private collectChildSceneNodes(fiber: Fiber): SceneGraphNode[] {
    const out: SceneGraphNode[] = [];
    for (const child of fiber.children) {
      out.push(...this.collectSceneNodes(child));
    }
    return out;
  }

  private collectSceneNodes(fiber: Fiber): SceneGraphNode[] {
    if (fiber.sceneNode) return [fiber.sceneNode];
    const out: SceneGraphNode[] = [];
    for (const child of fiber.children) {
      out.push(...this.collectSceneNodes(child));
    }
    return out;
  }

  private collectChildOverlayNodes(fiber: Fiber): OverlayChild[] {
    const out: OverlayChild[] = [];
    for (const child of fiber.children) {
      if (child.overlayChild !== undefined) {
        out.push(child.overlayChild);
      } else {
        out.push(...this.collectChildOverlayNodes(child));
      }
    }
    return out;
  }

  private unmountFiber(fiber: Fiber): void {
    fiber.disposed = true;
    for (const child of fiber.children) {
      this.unmountFiber(child);
    }
    for (const hook of fiber.hooks) {
      if (hook.kind === 'effect' && hook.cleanup) {
        try {
          hook.cleanup();
        } catch (err) {
          this.services.diagnostics.emit({
            severity: 'error',
            category: 'reconciler',
            code: 'MOCHI_E202_EFFECT_CLEANUP_ERROR',
            message: `Error during useEffect cleanup: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
        hook.cleanup = undefined;
      }
    }
    fiber.children = [];
  }

  private commitTree(startTime = performance.now()): void {
    this.structuralCommits++;
    const effects = this.pendingEffects;
    this.pendingEffects = [];

    for (const item of effects) {
      if (item.fiber.disposed) continue;
      item.slot.dirty = false;
      if (item.slot.cleanup) {
        item.slot.cleanup();
        item.slot.cleanup = undefined;
      }
      const cleanup = item.slot.create();
      if (typeof cleanup === 'function') {
        item.slot.cleanup = cleanup;
      }
    }

    const duration = performance.now() - startTime;
    this.services.onCommit(this.getSceneRoots(), duration);
  }
}
