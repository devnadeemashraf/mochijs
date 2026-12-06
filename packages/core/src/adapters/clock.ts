import type { ClockAdapter, ClockTickHandler } from '../ports.js';

const DEFAULT_FIXED_DT = 1 / 60;
const MAX_CLAMPED_DT = 0.1;

/**
 * Deterministic {@link ClockAdapter} controlled explicitly via `step(dtSeconds)`.
 * Used both by automated test suites and by Mochi DevTools pause/frame-step controls.
 */
export class ManualClock implements ClockAdapter {
  private handler: ClockTickHandler | undefined;
  private running = false;

  start(onTick: ClockTickHandler): void {
    this.handler = onTick;
    this.running = true;
  }

  stop(): void {
    this.running = false;
  }

  step(dtSeconds = DEFAULT_FIXED_DT): void {
    if (!this.handler) return;
    this.handler(Math.max(dtSeconds, 0));
  }

  isRunning(): boolean {
    return this.running;
  }

  dispose(): void {
    this.running = false;
    this.handler = undefined;
  }
}

/**
 * Browser `requestAnimationFrame`-backed {@link ClockAdapter} with clamped delta time
 * to avoid simulation spikes after tab switches, plus explicit single-frame stepping when paused.
 */
export class BrowserRafClock implements ClockAdapter {
  private handler: ClockTickHandler | undefined;
  private rafId: number | undefined;
  private lastTimestamp: number | undefined;
  private running = false;

  start(onTick: ClockTickHandler): void {
    this.handler = onTick;
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = undefined;
    this.scheduleNext();
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== undefined && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = undefined;
    }
    this.lastTimestamp = undefined;
  }

  step(dtSeconds = DEFAULT_FIXED_DT): void {
    if (!this.handler) return;
    this.handler(Math.min(Math.max(dtSeconds, 0), MAX_CLAMPED_DT));
  }

  isRunning(): boolean {
    return this.running;
  }

  dispose(): void {
    this.stop();
    this.handler = undefined;
  }

  private scheduleNext(): void {
    if (!this.running || typeof requestAnimationFrame !== 'function') return;
    this.rafId = requestAnimationFrame((now) => {
      if (!this.running || !this.handler) return;
      const dt =
        this.lastTimestamp === undefined
          ? DEFAULT_FIXED_DT
          : Math.min(Math.max((now - this.lastTimestamp) / 1000, 0), MAX_CLAMPED_DT);
      this.lastTimestamp = now;
      this.handler(dt);
      if (this.running) {
        this.scheduleNext();
      }
    });
  }
}
