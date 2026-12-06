import type { InputAdapter, PointerSnapshot } from '../ports.js';

function normalizeKey(code: string): string {
  return code;
}

/**
 * Programmatic {@link InputAdapter} for headless testing, MCP scripted playtesting,
 * and virtual touch-control overlays.
 */
export class VirtualInputAdapter implements InputAdapter {
  private readonly held = new Set<string>();
  private readonly justPressed = new Set<string>();
  private pointer: PointerSnapshot = { x: 0, y: 0, isDown: false };

  pressKey(code: string): void {
    const key = normalizeKey(code);
    if (!this.held.has(key)) {
      this.justPressed.add(key);
    }
    this.held.add(key);
  }

  releaseKey(code: string): void {
    this.held.delete(normalizeKey(code));
  }

  setPointer(x: number, y: number, isDown = this.pointer.isDown): void {
    this.pointer = { x, y, isDown };
  }

  clearAll(): void {
    this.held.clear();
    this.justPressed.clear();
    this.pointer = { x: 0, y: 0, isDown: false };
  }

  isKeyDown(code: string): boolean {
    return this.held.has(normalizeKey(code));
  }

  wasKeyPressed(code: string): boolean {
    return this.justPressed.has(normalizeKey(code));
  }

  getAxis(negativeKey: string, positiveKey: string): number {
    const neg = this.isKeyDown(negativeKey) ? 1 : 0;
    const pos = this.isKeyDown(positiveKey) ? 1 : 0;
    return pos - neg;
  }

  getPointer(): PointerSnapshot {
    return { ...this.pointer };
  }

  beginFrame(): void {
    // Held and edge-pressed states remain active across the frame callback pass.
  }

  endFrame(): void {
    this.justPressed.clear();
  }

  dispose(): void {
    this.clearAll();
  }
}

/**
 * Browser DOM keyboard + pointer {@link InputAdapter} attached to a target window and canvas.
 * Supports both KeyboardEvent `code` (e.g. `KeyW`, `ArrowUp`) and normalized `key` aliases.
 */
export class DomInputAdapter implements InputAdapter {
  private readonly virtual = new VirtualInputAdapter();
  private readonly targetWindow: Window;
  private readonly canvas: HTMLElement;
  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onKeyUp: (e: KeyboardEvent) => void;
  private readonly onPointerMove: (e: PointerEvent) => void;
  private readonly onPointerDown: (e: PointerEvent) => void;
  private readonly onPointerUp: () => void;
  private readonly onBlur: () => void;

  constructor(canvas: HTMLElement, targetWindow: Window = window) {
    this.canvas = canvas;
    this.targetWindow = targetWindow;

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      this.virtual.pressKey(event.code);
      if (event.key.length === 1) {
        this.virtual.pressKey(event.key.toLowerCase());
      }
    };

    this.onKeyUp = (event: KeyboardEvent) => {
      this.virtual.releaseKey(event.code);
      if (event.key.length === 1) {
        this.virtual.releaseKey(event.key.toLowerCase());
      }
    };

    const updatePointer = (event: PointerEvent, isDown?: boolean) => {
      const rect = this.canvas.getBoundingClientRect();
      this.virtual.setPointer(event.clientX - rect.left, event.clientY - rect.top, isDown);
    };

    this.onPointerMove = (event: PointerEvent) => updatePointer(event);
    this.onPointerDown = (event: PointerEvent) => updatePointer(event, true);
    this.onPointerUp = () => {
      const curr = this.virtual.getPointer();
      this.virtual.setPointer(curr.x, curr.y, false);
    };
    this.onBlur = () => this.virtual.clearAll();

    this.targetWindow.addEventListener('keydown', this.onKeyDown);
    this.targetWindow.addEventListener('keyup', this.onKeyUp);
    this.targetWindow.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.targetWindow.addEventListener('pointerup', this.onPointerUp);
  }

  isKeyDown(code: string): boolean {
    return this.virtual.isKeyDown(code);
  }

  wasKeyPressed(code: string): boolean {
    return this.virtual.wasKeyPressed(code);
  }

  getAxis(negativeKey: string, positiveKey: string): number {
    return this.virtual.getAxis(negativeKey, positiveKey);
  }

  getPointer(): PointerSnapshot {
    return this.virtual.getPointer();
  }

  beginFrame(): void {
    this.virtual.beginFrame();
  }

  endFrame(): void {
    this.virtual.endFrame();
  }

  dispose(): void {
    this.targetWindow.removeEventListener('keydown', this.onKeyDown);
    this.targetWindow.removeEventListener('keyup', this.onKeyUp);
    this.targetWindow.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.targetWindow.removeEventListener('pointerup', this.onPointerUp);
    this.virtual.dispose();
  }
}
