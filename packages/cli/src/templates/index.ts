import type { StudioTemplateMeta } from '@mochi/studio';
import { renderBlankMainSceneSource, renderBlankReadmeSource } from './blank.js';
import { buildEightDirFiles } from './eight-dir.js';
import { buildGrid4DirFiles } from './grid-4dir.js';

/** Supported project template identifiers. */
export const AVAILABLE_TEMPLATES = ['blank', 'grid-4dir', '8dir'] as const;

export type TemplateId = (typeof AVAILABLE_TEMPLATES)[number];

/** Rich Studio card metadata derived from the canonical CLI template list. */
export const TEMPLATE_STUDIO_META: readonly StudioTemplateMeta[] = [
  {
    id: 'blank',
    title: 'Blank Hello World',
    badge: 'Minimal',
    category: 'Sandbox / Starter',
    tagline: 'Bare-minimum declarative scene to start completely clean.',
    description:
      'Minimal <World>, <Camera2D>, Mochi mascot sprite, Hello World text, and automatic @mochi/workspace VS Code typegen.',
    movementModel: 'Custom / Static starter',
    visualsAndShaders: 'Clean 2D backdrop stage',
    audioAndHud: 'Minimal 1-line title HUD',
    features: ['Hello World scene', '@mochi/workspace typegen', 'Zero boilerplate'],
  },
  {
    id: 'grid-4dir',
    title: '4-Dir Grid RPG',
    badge: 'Grid RPG',
    category: 'RPG / Tile-Locked',
    tagline: 'Pokémon-style tile movement with lighting, CRT shader & audio.',
    description:
      'Tile-locked 4-directional movement with seamless corner chaining, single-tap turn-in-place, obstacle collision, synthesized WAV audio, lanterns, and Play/Mute Menu HUD.',
    movementModel: '4-Dir Tile Grid (useGridMovement)',
    visualsAndShaders: 'CRT-Retro shader + 3 PointLights',
    audioAndHud: 'Ambient + Step/Bump WAVs + Menu HUD',
    features: ['Corner-safe grid movement', 'Hedge obstacles + map JSON', 'Play/Pause & Mute HUD'],
    recommended: true,
  },
  {
    id: '8dir',
    title: '8-Dir Smooth Action',
    badge: 'Action 8-Dir',
    category: 'Top-Down / Smooth',
    tagline: 'Normalized diagonal movement with aurora shader & beacons.',
    description:
      'Continuous 8-directional movement using normalizeInputAxes inside useFrame, twilight aurora-ripple shader pass, glowing cyan/coral PointLights, ambient WAV track, and Play/Mute Menu HUD.',
    movementModel: '8-Dir Normalized (normalizeInputAxes)',
    visualsAndShaders: 'Aurora-Ripple shader + 3 PointLights',
    audioAndHud: 'Ambient + Step WAVs + Menu HUD',
    features: ['Smooth diagonal velocity', 'Glowing arena beacons', 'Play/Pause & Mute HUD'],
  },
];

/** Human-readable template descriptions displayed by CLI `--help` and `create-mochi-app`. */
export const TEMPLATE_DESCRIPTIONS: Record<TemplateId, string> = {
  blank: TEMPLATE_STUDIO_META[0]!.description,
  'grid-4dir': TEMPLATE_STUDIO_META[1]!.description,
  '8dir': TEMPLATE_STUDIO_META[2]!.description,
};

/** Returns template-specific scene, HUD, map, audio WAV, and README files. */
export function getTemplateOverlayFiles(
  template: TemplateId,
  projectName: string,
): Record<string, string | Buffer> {
  switch (template) {
    case 'blank':
      return {
        'src/scenes/MainScene.tsx': renderBlankMainSceneSource(projectName),
        'README.md': renderBlankReadmeSource(projectName),
      };
    case 'grid-4dir':
      return buildGrid4DirFiles(projectName);
    case '8dir':
      return buildEightDirFiles(projectName);
  }
}
