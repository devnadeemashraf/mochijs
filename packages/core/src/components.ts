import type { MochiChild, MochiElement } from './jsx.js';
import { jsx } from './jsx-runtime.js';
import type { ShaderPreset } from './ports.js';
import {
  HudContext,
  type SceneController,
  SceneControllerContext,
  useAudio,
  useEffect,
  usePostFrameScheduler,
  useScene,
  useState,
} from './reconciler.js';
import { HOST_TAGS } from './scene-graph.js';
import type { MaybeSignal } from './signals.js';

/** Props accepted by `<World>`. */
export interface WorldProps {
  /** Canvas background hex color (e.g. `"#0b1020"`). */
  background?: MaybeSignal<string>;
  /** Grid tile unit in pixels (default `16`). */
  tileSize?: number;
  /** Name of the active `<Scene>` mounted initially. */
  initialScene?: string;
  children?: MochiChild;
}

/** Root simulation container declaring world settings and active scenes. */
export function World(props: WorldProps): MochiElement {
  const [activeScene, setActiveScene] = useState(props.initialScene ?? 'default');
  const schedulePostFrame = usePostFrameScheduler();

  const controller: SceneController = {
    current: activeScene,
    transitionTo: (nextScene: string) => {
      if (nextScene === activeScene) return;
      schedulePostFrame(() => {
        setActiveScene(nextScene);
      });
    },
  };

  return jsx(SceneControllerContext.Provider, {
    value: controller,
    children: jsx(HOST_TAGS.world, {
      background: props.background ?? '#0b1020',
      tileSize: props.tileSize ?? 16,
      children: props.children,
    }),
  });
}

/** Props accepted by `<Scene>`. */
export interface SceneProps {
  /** Unique scene identifier matched by `World.initialScene` and `scene.transitionTo(name)`. */
  name: string;
  children?: MochiChild;
}

/** Named scene subtree mounted when active in the parent `<World>`. */
export function Scene(props: SceneProps): MochiElement | null {
  const scene = useScene();
  if (scene.current !== props.name) {
    return null;
  }
  return jsx(HOST_TAGS.scene, {
    name: props.name,
    children: props.children,
  });
}

/** Props accepted by `<Camera2D>`. */
export interface Camera2DProps {
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  zoom?: MaybeSignal<number>;
}

/** 2D orthographic camera centered on `(x, y)` with zoom scale. */
export function Camera2D(props: Camera2DProps): MochiElement {
  return jsx(HOST_TAGS.camera, {
    x: props.x ?? 0,
    y: props.y ?? 0,
    zoom: props.zoom ?? 1,
  });
}

/** Props accepted by `<Entity>`. */
export interface EntityProps {
  id?: string;
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  rotation?: MaybeSignal<number>;
  scale?: MaybeSignal<number>;
  children?: MochiChild;
}

/** Hierarchical 2D transform node inside a `<World>` or `<Scene>`. */
export function Entity(props: EntityProps): MochiElement {
  return jsx(HOST_TAGS.entity, {
    id: props.id,
    x: props.x ?? 0,
    y: props.y ?? 0,
    rotation: props.rotation ?? 0,
    scale: props.scale ?? 1,
    children: props.children,
  });
}

/** Props accepted by `<Rect>`. */
export interface RectProps {
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  width?: MaybeSignal<number>;
  height?: MaybeSignal<number>;
  color?: MaybeSignal<string>;
  alpha?: MaybeSignal<number>;
  rotation?: MaybeSignal<number>;
  zIndex?: MaybeSignal<number>;
}

/** Solid colored rectangle primitive centered at `(x, y)`. */
export function Rect(props: RectProps): MochiElement {
  return jsx(HOST_TAGS.rect, { ...props });
}

/** Props accepted by `<Circle>`. */
export interface CircleProps {
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  radius?: MaybeSignal<number>;
  color?: MaybeSignal<string>;
  alpha?: MaybeSignal<number>;
  zIndex?: MaybeSignal<number>;
}

/** Solid circle primitive centered at `(x, y)`. */
export function Circle(props: CircleProps): MochiElement {
  return jsx(HOST_TAGS.circle, { ...props });
}

/** Props accepted by `<Sprite>`. */
export interface SpriteProps {
  src: MaybeSignal<string>;
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  width?: MaybeSignal<number>;
  height?: MaybeSignal<number>;
  tint?: MaybeSignal<string>;
  alpha?: MaybeSignal<number>;
  rotation?: MaybeSignal<number>;
  zIndex?: MaybeSignal<number>;
}

/** Textured 2D sprite primitive with nearest-neighbor crisp pixel rendering. */
export function Sprite(props: SpriteProps): MochiElement {
  return jsx(HOST_TAGS.sprite, { ...props });
}

/** Props accepted by `<Text>`. */
export interface TextProps {
  text: MaybeSignal<string>;
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  color?: MaybeSignal<string>;
  fontSize?: MaybeSignal<number>;
  fontFamily?: MaybeSignal<string>;
  align?: 'left' | 'center' | 'right';
  alpha?: MaybeSignal<number>;
  zIndex?: MaybeSignal<number>;
}

/** Crisp canvas-rendered text primitive positioned in world coordinates. */
export function Text(props: TextProps): MochiElement {
  return jsx(HOST_TAGS.text, { ...props });
}

/** Props accepted by `<Hud>`. */
export interface HudProps {
  children?: MochiChild;
}

/** HTML/CSS overlay container rendered synchronously above the game canvas. */
export function Hud(props: HudProps): MochiElement {
  return jsx(HudContext.Provider, {
    value: true,
    children: jsx(HOST_TAGS.hud, { children: props.children }),
  });
}

/** Props accepted by `<Environment>`. */
export interface EnvironmentProps {
  ambientColor?: MaybeSignal<string>;
  ambientIntensity?: MaybeSignal<number>;
  bloom?: MaybeSignal<number>;
  vignette?: MaybeSignal<number>;
}

/** Configures scene-wide ambient lighting, bloom, and diorama vignette without writing shaders. */
export function Environment(props: EnvironmentProps): MochiElement {
  return jsx(HOST_TAGS.environment, {
    ambientColor: props.ambientColor ?? '#ffffff',
    ambientIntensity: props.ambientIntensity ?? 1,
    bloom: props.bloom ?? 0,
    vignette: props.vignette ?? 0,
  });
}

/** Props accepted by `<PointLight>`. */
export interface PointLightProps {
  x?: MaybeSignal<number>;
  y?: MaybeSignal<number>;
  radius?: MaybeSignal<number>;
  color?: MaybeSignal<string>;
  intensity?: MaybeSignal<number>;
  flicker?: MaybeSignal<number>;
}

/** Dynamic 2D point light casting soft illumination around props or nested entities. */
export function PointLight(props: PointLightProps): MochiElement {
  return jsx(HOST_TAGS.light, {
    x: props.x ?? 0,
    y: props.y ?? 0,
    radius: props.radius ?? 160,
    color: props.color ?? '#fbbf24',
    intensity: props.intensity ?? 1,
    flicker: props.flicker ?? 0,
  });
}

/** Props accepted by `<ShaderPass>`. */
export interface ShaderPassProps {
  preset?: ShaderPreset;
  intensity?: MaybeSignal<number>;
}

/** Applies a built-in full-screen WebGL2 level shader pass (`diorama-glow`, `crt-retro`, `aurora-ripple`). */
export function ShaderPass(props: ShaderPassProps): MochiElement {
  return jsx(HOST_TAGS.shader, {
    preset: props.preset ?? 'diorama-glow',
    intensity: props.intensity ?? 0.35,
  });
}

/** Props accepted by `<AudioSource>`. */
export interface AudioSourceProps {
  src: string;
  loop?: boolean;
  volume?: number;
  playing?: boolean;
}

/** Declarative background music source bound to the engine's {@link AudioAdapter}. */
export function AudioSource(props: AudioSourceProps): MochiElement | null {
  const audio = useAudio();
  const playing = props.playing ?? true;
  const loop = props.loop ?? true;
  const volume = props.volume ?? 0.45;

  useEffect(() => {
    if (!playing) {
      audio.stopMusic();
      return;
    }
    void audio.playMusic(props.src, { loop, volume });
    return () => {
      audio.stopMusic();
    };
  }, [audio, props.src, loop, volume, playing]);

  return null;
}
