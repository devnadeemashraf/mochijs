import type { SourceLocation } from '@mochi/plugin-sdk';
import { Fragment, type JSX, type MochiChild, type MochiElement, type MochiKey } from './jsx.js';

export { Fragment };
export type { JSX };

/** Creates a Mochi JSX element (production automatic transform entry point). */
export function jsx<P extends object>(
  type: string | typeof Fragment | ((props: P) => MochiChild),
  props: P,
  key?: MochiKey,
  source?: SourceLocation,
): MochiElement {
  return {
    $$mochi: true,
    type,
    props: props as Record<string, unknown>,
    ...(key !== undefined ? { key } : {}),
    ...(source !== undefined ? { source } : {}),
  };
}

/** Creates a Mochi JSX element with static children array. */
export const jsxs = jsx;

/** Development-mode JSX factory preserving file/line metadata for Mochi DevTools. */
export function jsxDEV<P extends object>(
  type: string | typeof Fragment | ((props: P) => MochiChild),
  props: P,
  key: MochiKey | undefined,
  _isStaticChildren: boolean,
  source?: { fileName?: string; lineNumber?: number; columnNumber?: number },
): MochiElement {
  const normalizedSource: SourceLocation | undefined =
    source?.fileName !== undefined
      ? {
          file: source.fileName,
          ...(source.lineNumber !== undefined ? { line: source.lineNumber } : {}),
          ...(source.columnNumber !== undefined ? { column: source.columnNumber } : {}),
        }
      : undefined;

  return jsx(type, props, key, normalizedSource);
}
