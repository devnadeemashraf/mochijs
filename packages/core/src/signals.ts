const SIGNAL_BRAND = Symbol('mochi.signal');

/** Read-only reactive signal holding transient frame or UI state. */
export interface ReadonlySignal<T> {
  readonly [SIGNAL_BRAND]: true;
  readonly value: T;
  peek(): T;
  subscribe(listener: (next: T) => void): () => void;
}

/** Mutable lock-free reactive signal updated inside `useFrame` without structural re-renders. */
export interface Signal<T> extends ReadonlySignal<T> {
  value: T;
}

/** A value that may be passed either directly or as a reactive {@link ReadonlySignal}. */
export type MaybeSignal<T> = T | ReadonlySignal<T>;

/** Returns `true` when `value` is a Mochi {@link ReadonlySignal}. */
export function isSignal<T>(value: unknown): value is ReadonlySignal<T> {
  return typeof value === 'object' && value !== null && SIGNAL_BRAND in value;
}

/** Unwraps either a raw value or the current value of a {@link ReadonlySignal}. */
export function resolveSignal<T>(value: MaybeSignal<T>): T {
  return isSignal(value) ? value.peek() : value;
}

/** Creates a reactive {@link Signal} holding transient mutable state. */
export function createSignal<T>(initialValue: T): Signal<T> {
  let current = initialValue;
  const listeners = new Set<(next: T) => void>();

  const sig: Signal<T> = {
    [SIGNAL_BRAND]: true,
    get value(): T {
      return current;
    },
    set value(next: T) {
      if (Object.is(current, next)) return;
      current = next;
      for (const listener of listeners) {
        listener(next);
      }
    },
    peek(): T {
      return current;
    },
    subscribe(listener: (next: T) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  return sig;
}

/** Derived signal with explicit cleanup for source subscriptions. */
export interface ComputedSignal<T> extends ReadonlySignal<T> {
  dispose(): void;
}

/** Derives a read-only signal computed from one or more source signals. */
export function computed<T>(
  deps: readonly ReadonlySignal<unknown>[],
  compute: () => T,
): ComputedSignal<T> {
  const derived = createSignal(compute());
  const unsubs = deps.map((dep) =>
    dep.subscribe(() => {
      derived.value = compute();
    }),
  );
  return {
    [SIGNAL_BRAND]: true,
    get value(): T {
      return derived.value;
    },
    peek: () => derived.peek(),
    subscribe: (listener) => derived.subscribe(listener),
    dispose: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}
