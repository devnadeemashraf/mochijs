import { MochiError, type SourceLocation } from '@mochi/plugin-sdk';

/** Diagnostic event severity levels emitted onto {@link DiagnosticsBus}. */
export type DiagnosticSeverity = 'info' | 'warn' | 'error';

/** Engine subsystem emitting a diagnostic event. */
export type DiagnosticCategory =
  'engine' | 'reconciler' | 'clock' | 'renderer' | 'input' | 'plugin' | 'hmr';

/** Structured record stored in the {@link DiagnosticsBus} ring buffer. */
export interface DiagnosticEvent {
  readonly id: number;
  readonly timestamp: number;
  readonly frame: number;
  readonly severity: DiagnosticSeverity;
  readonly category: DiagnosticCategory;
  readonly code: string;
  readonly message: string;
  readonly hint?: string;
  readonly location?: SourceLocation;
  readonly data?: Record<string, unknown>;
}

/** Input payload for emitting a diagnostic event. */
export type DiagnosticInput = Omit<DiagnosticEvent, 'id' | 'timestamp' | 'frame'> & {
  frame?: number;
};

/**
 * Structured observability stream for frame metrics, reconciler violations,
 * plugin timings, HMR reloads, and prescriptive {@link MochiError} diagnostics.
 */
export class DiagnosticsBus {
  private readonly maxEvents: number;
  private readonly events: DiagnosticEvent[] = [];
  private readonly listeners = new Set<(event: DiagnosticEvent) => void>();
  private nextId = 1;
  private currentFrame = 0;

  constructor(maxEvents = 250) {
    this.maxEvents = maxEvents;
  }

  /** Updates the current simulation frame counter attached to emitted events. */
  setFrame(frame: number): void {
    this.currentFrame = frame;
  }

  /** Emits a structured diagnostic event and notifies active subscribers. */
  emit(input: DiagnosticInput): DiagnosticEvent {
    const event: DiagnosticEvent = {
      id: this.nextId++,
      timestamp: Date.now(),
      frame: input.frame ?? this.currentFrame,
      severity: input.severity,
      category: input.category,
      code: input.code,
      message: input.message,
      ...(input.hint !== undefined ? { hint: input.hint } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.data !== undefined ? { data: input.data } : {}),
    };

    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }

    for (const listener of this.listeners) {
      listener(event);
    }
    return event;
  }

  /** Emits a {@link MochiError} as an error diagnostic event. */
  emitError(category: DiagnosticCategory, error: MochiError): DiagnosticEvent {
    return this.emit({
      severity: 'error',
      category,
      code: error.code,
      message: error.message,
      ...(error.hint !== undefined ? { hint: error.hint } : {}),
      ...(error.location !== undefined ? { location: error.location } : {}),
      ...(error.availableOptions !== undefined
        ? { data: { availableOptions: [...error.availableOptions] } }
        : {}),
    });
  }

  /** Returns a shallow copy of buffered diagnostic events. */
  getEvents(filter?: {
    severity?: DiagnosticSeverity;
    category?: DiagnosticCategory;
  }): DiagnosticEvent[] {
    if (!filter) return [...this.events];
    return this.events.filter((event) => {
      if (filter.severity && event.severity !== filter.severity) return false;
      if (filter.category && event.category !== filter.category) return false;
      return true;
    });
  }

  /** Clears buffered diagnostic history. */
  clear(): void {
    this.events.length = 0;
  }

  /** Subscribes to newly emitted diagnostic events. */
  subscribe(listener: (event: DiagnosticEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export { MochiError };
