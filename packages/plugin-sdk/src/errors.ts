/** Source code location metadata attached to diagnostic errors and JSX nodes. */
export interface SourceLocation {
  file: string;
  line?: number;
  column?: number;
}

/** Options accepted by {@link MochiError}. */
export interface MochiErrorOptions {
  code: string;
  message: string;
  hint?: string;
  docsUrl?: string;
  availableOptions?: readonly string[];
  location?: SourceLocation;
  cause?: unknown;
}

/**
 * Canonical structured error for all MochiJS packages.
 * Always carries a stable error code and an actionable remediation hint.
 */
export class MochiError extends Error {
  readonly code: string;
  readonly hint: string | undefined;
  readonly docsUrl: string | undefined;
  readonly availableOptions: readonly string[] | undefined;
  readonly location: SourceLocation | undefined;

  constructor(options: MochiErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'MochiError';
    this.code = options.code;
    this.hint = options.hint;
    this.docsUrl = options.docsUrl;
    this.availableOptions = options.availableOptions;
    this.location = options.location;
  }

  /** Renders a human- and AI-readable diagnostic block with location, hint, and valid options. */
  format(): string {
    const lines: string[] = [`[${this.code}] ${this.message}`];
    if (this.location) {
      const loc =
        this.location.line !== undefined
          ? `${this.location.file}:${this.location.line}${this.location.column !== undefined ? `:${this.location.column}` : ''}`
          : this.location.file;
      lines.push(`  at ${loc}`);
    }
    if (this.hint) {
      lines.push(`  Hint: ${this.hint}`);
    }
    if (this.availableOptions && this.availableOptions.length > 0) {
      lines.push(`  Available: ${this.availableOptions.join(', ')}`);
    }
    if (this.docsUrl) {
      lines.push(`  Docs: ${this.docsUrl}`);
    }
    return lines.join('\n');
  }
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[n] ?? 0;
}

/**
 * Returns the closest matching candidate identifiers for typo suggestions.
 */
export function findClosestMatches(
  query: string,
  candidates: readonly string[],
  maxResults = 3,
): string[] {
  const normalizedQuery = query.toLowerCase();
  const maxDist = Math.max(2, Math.ceil(normalizedQuery.length * 0.45));

  return candidates
    .map((candidate) => ({
      candidate,
      distance: levenshtein(normalizedQuery, candidate.toLowerCase()),
    }))
    .filter((entry) => entry.distance <= maxDist)
    .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))
    .slice(0, maxResults)
    .map((entry) => entry.candidate);
}
