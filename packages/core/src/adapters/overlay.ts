import type { OverlayAdapter, OverlayChild, OverlayVNode } from '../ports.js';
import { isSignal } from '../signals.js';

function isVNode(child: OverlayChild): child is OverlayVNode {
  return typeof child === 'object' && child !== null && 'tag' in child;
}

function collectText(nodes: readonly OverlayChild[]): string {
  const parts: string[] = [];
  for (const child of nodes) {
    if (typeof child === 'string' || typeof child === 'number') {
      parts.push(String(child));
    } else if (isSignal<string | number>(child)) {
      parts.push(String(child.peek()));
    } else if (isVNode(child)) {
      parts.push(collectText(child.children));
    }
  }
  return parts.join('');
}

/**
 * Headless {@link OverlayAdapter} that captures `<Hud>` markup for test assertions.
 */
export class HeadlessOverlayAdapter implements OverlayAdapter {
  private lastNodes: readonly OverlayChild[] = [];

  commit(nodes: readonly OverlayChild[]): void {
    this.lastNodes = nodes;
  }

  getNodes(): readonly OverlayChild[] {
    return this.lastNodes;
  }

  serializeText(): string {
    return collectText(this.lastNodes);
  }

  dispose(): void {
    this.lastNodes = [];
  }
}

/**
 * Browser DOM {@link OverlayAdapter} mounting `<Hud>` elements above the game canvas,
 * updating reactive `Signal` text and styles directly without structural re-renders.
 */
export class DomOverlayAdapter implements OverlayAdapter {
  private readonly container: HTMLElement;
  private cleanups: Array<() => void> = [];

  constructor(container: HTMLElement) {
    this.container = container;
  }

  commit(nodes: readonly OverlayChild[]): void {
    this.clearSubscriptions();
    this.container.replaceChildren(...nodes.map((n) => this.createDomNode(n)));
  }

  serializeText(): string {
    return this.container.textContent ?? '';
  }

  dispose(): void {
    this.clearSubscriptions();
    this.container.replaceChildren();
  }

  private clearSubscriptions(): void {
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
  }

  private createDomNode(child: OverlayChild): Node {
    if (typeof child === 'string' || typeof child === 'number') {
      return document.createTextNode(String(child));
    }
    if (isSignal(child)) {
      const text = document.createTextNode(String(child.peek()));
      this.cleanups.push(
        child.subscribe((next) => {
          text.data = String(next);
        }),
      );
      return text;
    }

    const el = document.createElement(child.tag);
    this.applyProps(el, child.props);
    for (const nested of child.children) {
      el.appendChild(this.createDomNode(nested));
    }
    return el;
  }

  private applyProps(el: HTMLElement, props: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(props)) {
      if (key === 'children' || key === 'key' || value === undefined) continue;

      if (key === 'className') {
        if (isSignal<string>(value)) {
          el.className = value.peek();
          this.cleanups.push(
            value.subscribe((next) => {
              el.className = next;
            }),
          );
        } else if (typeof value === 'string') {
          el.className = value;
        }
        continue;
      }

      if (key === 'style' && typeof value === 'object' && value !== null) {
        const styleObj = value as Record<string, unknown>;
        for (const [styleProp, styleVal] of Object.entries(styleObj)) {
          const target = el.style as unknown as Record<string, string>;
          if (isSignal(styleVal)) {
            target[styleProp] = String(styleVal.peek());
            this.cleanups.push(
              styleVal.subscribe((next) => {
                target[styleProp] = String(next);
              }),
            );
          } else if (typeof styleVal === 'string' || typeof styleVal === 'number') {
            target[styleProp] = String(styleVal);
          }
        }
        continue;
      }

      if (key.startsWith('on') && typeof value === 'function') {
        const eventName = key.slice(2).toLowerCase();
        const listener = value as EventListener;
        el.addEventListener(eventName, listener);
        this.cleanups.push(() => {
          el.removeEventListener(eventName, listener);
        });
        continue;
      }

      if (isSignal(value)) {
        el.setAttribute(key, String(value.peek()));
        this.cleanups.push(
          value.subscribe((next) => {
            el.setAttribute(key, String(next));
          }),
        );
      } else if (typeof value === 'string' || typeof value === 'number') {
        el.setAttribute(key, String(value));
      } else if (typeof value === 'boolean' && value) {
        el.setAttribute(key, '');
      }
    }
  }
}
