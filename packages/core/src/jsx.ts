import type { SourceLocation } from '@mochi/plugin-sdk';
import type { ReadonlySignal } from './signals.js';

/** Sentinel symbol marking a Mochi JSX Fragment. */
export const Fragment = Symbol.for('mochi.fragment');

/** Valid key for keyed reconciliation. */
export type MochiKey = string | number;

/** Renderable child passed into JSX components or `<Hud>` elements. */
export type MochiChild =
  | MochiElement
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlySignal<string | number>
  | readonly MochiChild[];

/** Function component accepted by the Mochi JSX reconciler. */
export type MochiComponent<P = Record<string, unknown>> = (props: P) => MochiElement | null;

/** Valid JSX element type (contravariant on `never` so any component signature is assignable). */
export type MochiElementType = string | typeof Fragment | ((props: never) => MochiChild);

/** Immutable virtual element created by `mochijs/jsx-runtime`. */
export interface MochiElement<P = Record<string, unknown>> {
  readonly $$mochi: true;
  readonly type: MochiElementType;
  readonly props: P;
  readonly key?: MochiKey;
  readonly source?: SourceLocation;
}

/** Type guard for {@link MochiElement}. */
export function isMochiElement(value: unknown): value is MochiElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$$mochi' in value &&
    (value as { $$mochi?: unknown }).$$mochi === true
  );
}

/** Common DOM style properties supported on `<Hud>` HTML overlay elements. */
export type HudStyleValue = string | number | ReadonlySignal<string | number>;

/** Generic HTML element props available inside `<Hud>`. */
export interface HtmlElementProps {
  id?: string;
  className?: string | ReadonlySignal<string>;
  style?: Record<string, HudStyleValue | undefined>;
  children?: MochiChild;
  key?: MochiKey;
  onClick?: (event: MouseEvent) => void;
  onPointerDown?: (event: PointerEvent) => void;
  onInput?: (event: Event) => void;
  onChange?: (event: Event) => void;
  [dataOrAriaAttr: `data-${string}`]: string | number | ReadonlySignal<string | number> | undefined;
  [attr: string]: unknown;
}

/** Global JSX namespace consumed when `jsxImportSource` is `"mochijs"`. */
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace JSX {
  export type Element = MochiElement;
  export interface ElementChildrenAttribute {
    children: Record<never, never>;
  }
  export interface IntrinsicAttributes {
    key?: MochiKey;
  }
  export interface IntrinsicElements {
    div: HtmlElementProps;
    span: HtmlElementProps;
    p: HtmlElementProps;
    h1: HtmlElementProps;
    h2: HtmlElementProps;
    h3: HtmlElementProps;
    button: HtmlElementProps;
    section: HtmlElementProps;
    header: HtmlElementProps;
    footer: HtmlElementProps;
    ul: HtmlElementProps;
    li: HtmlElementProps;
    code: HtmlElementProps;
    strong: HtmlElementProps;
    em: HtmlElementProps;
    small: HtmlElementProps;
    input: HtmlElementProps;
    label: HtmlElementProps;
    img: HtmlElementProps & { src?: string; alt?: string };
    [tagName: string]: HtmlElementProps;
  }
}
