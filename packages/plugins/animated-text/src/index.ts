import { defineMochiPlugin } from '@mochi/plugin-sdk';
import {
  Fragment,
  HudContext,
  type MochiElement,
  type Signal,
  Text,
  createSignal,
  jsx,
  useContext,
  useDiagnostics,
  useEffect,
  useFrame,
  useMemo,
} from 'mochijs';

/** Supported animation styles rendered by {@link AnimatedText}. */
export type TextAnimationEffect = 'wave' | 'typewriter' | 'bounce' | 'rainbow' | 'shake';

/** Props accepted by {@link AnimatedText}. */
export interface AnimatedTextProps {
  /** Text string to animate character by character. */
  text: string;
  /** Animation preset (default `'wave'`). */
  effect?: TextAnimationEffect;
  /** Animation speed multiplier (default `4`). */
  speed?: number;
  /** Motion amplitude in pixels (default `6`). */
  amplitude?: number;
  /** Base text color (default `'#f8fafc'`). */
  color?: string;
  /** Font size in pixels (default `22`). */
  fontSize?: number;
  /** World X center when rendered inside `<World>` canvas (default `0`). */
  x?: number;
  /** World Y position when rendered inside `<World>` canvas (default `0`). */
  y?: number;
  /** Approximate character advance width in pixels on canvas (default `fontSize * 0.62`). */
  letterSpacing?: number;
  /** Optional zIndex when rendered inside `<World>`. */
  zIndex?: number;
  /** Optional className when rendered inside `<Hud>`. */
  className?: string;
}

/** Computed per-glyph transform and color for one animation frame. */
export interface AnimatedGlyphSample {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly alpha: number;
  readonly color: string;
}

const RAINBOW_PALETTE = ['#f472b6', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#a78bfa'] as const;

const STATE_ACTIVE_INSTANCES = 'activeInstances';
const STATE_PHASE_SECONDS = 'phaseSeconds';
const CODE_MOUNT = 'PLUGIN_ANIMATED_TEXT_MOUNT';
const CODE_UNMOUNT = 'PLUGIN_ANIMATED_TEXT_UNMOUNT';

/**
 * Pure deterministic per-character animation evaluator.
 * Useful for both canvas/HUD rendering and snapshot testing.
 */
export function computeAnimatedGlyphFrame(
  index: number,
  elapsed: number,
  options: {
    effect: TextAnimationEffect;
    speed: number;
    amplitude: number;
    baseColor: string;
  },
): AnimatedGlyphSample {
  const { effect, speed, amplitude, baseColor } = options;
  const phase = elapsed * speed - index * 0.45;

  switch (effect) {
    case 'wave':
      return {
        offsetX: 0,
        offsetY: Math.sin(phase) * amplitude,
        alpha: 1,
        color: baseColor,
      };
    case 'bounce':
      return {
        offsetX: 0,
        offsetY: -Math.abs(Math.sin(phase)) * amplitude,
        alpha: 1,
        color: baseColor,
      };
    case 'typewriter': {
      const revealedCount = Math.floor(elapsed * speed * 3);
      return {
        offsetX: 0,
        offsetY: 0,
        alpha: index <= revealedCount ? 1 : 0,
        color: baseColor,
      };
    }
    case 'rainbow': {
      const paletteIdx = Math.abs(Math.floor(elapsed * speed + index)) % RAINBOW_PALETTE.length;
      return {
        offsetX: 0,
        offsetY: Math.sin(phase) * (amplitude * 0.5),
        alpha: 1,
        color: RAINBOW_PALETTE[paletteIdx] ?? baseColor,
      };
    }
    case 'shake': {
      const sx = Math.sin(elapsed * speed * 9 + index * 1.7) * (amplitude * 0.4);
      const sy = Math.cos(elapsed * speed * 11 + index * 2.3) * (amplitude * 0.4);
      return {
        offsetX: sx,
        offsetY: sy,
        alpha: 1,
        color: baseColor,
      };
    }
  }
}

interface GlyphSignalSet {
  readonly x: Signal<number>;
  readonly y: Signal<number>;
  readonly alpha: Signal<number>;
  readonly color: Signal<string>;
  readonly transformCss: Signal<string>;
  readonly opacityCss: Signal<string>;
}

/**
 * Community plugin descriptor to register in `mochi.config.ts`.
 * Tracks active animated text instances and exposes diagnostics in Mochi DevTools.
 */
export const animatedTextPlugin = defineMochiPlugin({
  manifest: {
    name: '@community/mochi-animated-text',
    version: '0.1.0',
    displayName: 'Animated Text',
    description:
      'Community text-animation plugin supporting wave, typewriter, bounce, rainbow, and shake effects for MochiJS worlds and HUDs.',
    tier: 'community',
    engineVersion: '^0.1.0',
    permissions: ['ui:overlay', 'runtime:hooks'],
    author: 'Mochi Community Contributors',
    keywords: ['text', 'animation', 'wave', 'typewriter', 'ui', 'hud'],
    exports: {
      client: './dist/index.js',
      llmsDoc: './docs/llms.txt',
    },
  },
  hooks: {
    init(ctx) {
      ctx.setState(STATE_ACTIVE_INSTANCES, 0);
      ctx.setState(STATE_PHASE_SECONDS, 0);
      ctx.diagnostics.subscribe?.(
        (ev) => {
          const current = ctx.getState<number>(STATE_ACTIVE_INSTANCES) ?? 0;
          if (ev.code === CODE_MOUNT) {
            ctx.setState(STATE_ACTIVE_INSTANCES, current + 1);
          } else if (ev.code === CODE_UNMOUNT) {
            ctx.setState(STATE_ACTIVE_INSTANCES, Math.max(0, current - 1));
          }
        },
        { replay: true },
      );
      ctx.diagnostics.emit({
        type: 'animated_text_ready',
        source: '@community/mochi-animated-text',
        message: 'Animated Text community plugin initialized.',
      });
    },
    preUpdate(ctx) {
      ctx.setState(STATE_PHASE_SECONDS, Number(ctx.elapsed.toFixed(2)));
    },
  },
  devPanel: {
    title: 'Animated Text',
    summary: 'Tracks active 60 FPS signal-driven text components.',
    inspect(ctx) {
      return {
        activeInstances: ctx.getState<number>(STATE_ACTIVE_INSTANCES) ?? 0,
        phaseSeconds: ctx.getState<number>(STATE_PHASE_SECONDS) ?? 0,
      };
    },
  },
  llmsDoc:
    '<AnimatedText text="Hello!" effect="wave" | "typewriter" | "bounce" | "rainbow" | "shake" />',
});

/**
 * Renders 60 FPS signal-animated text seamlessly inside either `<World>` (canvas)
 * or `<Hud>` (accessible DOM overlay) with zero structural re-renders.
 */
export function AnimatedText(props: AnimatedTextProps): MochiElement {
  const insideHud = useContext(HudContext);
  const diagnostics = useDiagnostics();
  const effect = props.effect ?? 'wave';
  const speed = props.speed ?? 4;
  const amplitude = props.amplitude ?? 6;
  const baseColor = props.color ?? '#f8fafc';
  const fontSize = props.fontSize ?? 22;
  const baseX = props.x ?? 0;
  const baseY = props.y ?? 0;
  const step = props.letterSpacing ?? fontSize * 0.62;
  const zIndex = props.zIndex ?? 10;

  const chars = useMemo(() => [...props.text], [props.text]);
  const glyphSignals = useMemo<GlyphSignalSet[]>(() => {
    const startX = baseX - ((chars.length - 1) * step) / 2;
    return chars.map((_, idx) => ({
      x: createSignal(startX + idx * step),
      y: createSignal(baseY),
      alpha: createSignal(effect === 'typewriter' ? 0 : 1),
      color: createSignal(baseColor),
      transformCss: createSignal('translate(0px, 0px)'),
      opacityCss: createSignal(effect === 'typewriter' ? '0' : '1'),
    }));
  }, [chars.length, baseX, baseY, step, baseColor, effect]);

  useEffect(() => {
    diagnostics.emit({
      severity: 'info',
      category: 'plugin',
      code: CODE_MOUNT,
      message: `Mounted AnimatedText (${effect})`,
    });
    return () => {
      diagnostics.emit({
        severity: 'info',
        category: 'plugin',
        code: CODE_UNMOUNT,
        message: 'Unmounted AnimatedText',
      });
    };
  }, [diagnostics, effect]);

  useFrame((_dt, elapsed) => {
    const startX = baseX - ((chars.length - 1) * step) / 2;
    for (let i = 0; i < glyphSignals.length; i++) {
      const sample = computeAnimatedGlyphFrame(i, elapsed, {
        effect,
        speed,
        amplitude,
        baseColor,
      });
      const sig = glyphSignals[i]!;
      sig.x.value = startX + i * step + sample.offsetX;
      sig.y.value = baseY + sample.offsetY;
      sig.alpha.value = sample.alpha;
      sig.color.value = sample.color;
      sig.transformCss.value = `translate(${sample.offsetX.toFixed(1)}px, ${sample.offsetY.toFixed(1)}px)`;
      sig.opacityCss.value = String(sample.alpha);
    }
  });

  if (insideHud) {
    return jsx('div', {
      'data-mochi-plugin': '@community/mochi-animated-text',
      className: props.className,
      style: {
        display: 'inline-flex',
        fontSize: `${fontSize}px`,
        fontWeight: '700',
        letterSpacing: '0.02em',
        userSelect: 'none',
      },
      children: chars.map((ch, idx) => {
        const sig = glyphSignals[idx]!;
        return jsx(
          'span',
          {
            style: {
              display: 'inline-block',
              whiteSpace: 'pre',
              color: sig.color,
              transform: sig.transformCss,
              opacity: sig.opacityCss,
              willChange: 'transform',
            },
            children: ch,
          },
          idx,
        );
      }),
    });
  }

  return jsx(Fragment, {
    children: chars.map((ch, idx) => {
      const sig = glyphSignals[idx]!;
      return jsx(
        Text,
        {
          text: ch,
          x: sig.x,
          y: sig.y,
          color: sig.color,
          alpha: sig.alpha,
          fontSize,
          zIndex,
        },
        idx,
      );
    }),
  });
}

export default animatedTextPlugin;
