---
name: MochiJS Client & Studio
description: Playful tactile handheld hardware aesthetic combining Candy Crimson action surfaces, the Sakura Mochi mascot, Sugar Porcelain paper daylight, and Deep Berry Console dark stages.
colors:
  candy-crimson: '#e11d48'
  candy-raspberry: '#be123c'
  candy-raspberry-deep: '#9f1239'
  sakura-pink: '#f472b6'
  sakura-mochi: '#fbcfe8'
  sakura-mist: '#fdebf2'
  porcelain-ground: '#fff7fa'
  porcelain-soft: '#fcf0f5'
  berry-console: '#171126'
  berry-chassis: '#1e1633'
  berry-screen: '#141026'
  berry-muted: '#524468'
  soda-cyan: '#0891b2'
  soda-mint: '#cffafe'
  soda-ink: '#0e7490'
  lemon-fizz: '#fbbf24'
  studio-void: '#0b0e14'
typography:
  display:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: '4.45rem'
    fontWeight: 800
    lineHeight: 0.96
    letterSpacing: '-0.032em'
  headline:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: '3rem'
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: '-0.032em'
  title:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: '1.35rem'
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: '-0.02em'
  body:
    fontFamily: "'Figtree', system-ui, sans-serif"
    fontSize: '1.0625rem'
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: '0em'
  label:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: '0.78rem'
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: '0.02em'
rounded:
  field: '10px'
  button: '14px'
  window: '16px'
  deck: '22px'
  screen: '20px'
  console: '34px'
  pill: '999px'
spacing:
  xs: '6px'
  sm: '12px'
  md: '20px'
  lg: '28px'
  xl: '44px'
  section: '86px'
components:
  button-primary:
    backgroundColor: '{colors.candy-raspberry}'
    textColor: '#ffffff'
    rounded: '{rounded.button}'
    padding: '14px 22px'
  button-primary-hover:
    backgroundColor: '{colors.candy-raspberry-deep}'
  button-secondary:
    backgroundColor: '#ffffff'
    textColor: '{colors.berry-console}'
    rounded: '{rounded.button}'
    padding: '14px 22px'
  button-dark:
    backgroundColor: '{colors.berry-console}'
    textColor: '{colors.porcelain-ground}'
    rounded: '{rounded.button}'
    padding: '14px 22px'
  sticker-badge:
    backgroundColor: '{colors.soda-mint}'
    textColor: '{colors.soda-ink}'
    rounded: '{rounded.pill}'
    padding: '5px 14px'
  cli-pill:
    backgroundColor: '{colors.berry-console}'
    textColor: '{colors.sakura-mochi}'
    rounded: '{rounded.button}'
    padding: '12px 16px'
  cartridge-tab:
    backgroundColor: '#ffffff'
    textColor: '{colors.berry-console}'
    rounded: '{rounded.window}'
    padding: '18px 18px 14px'
  cartridge-tab-active:
    backgroundColor: '{colors.berry-console}'
    textColor: '{colors.porcelain-ground}'
  studio-panel:
    backgroundColor: '{colors.berry-console}'
    textColor: '{colors.porcelain-ground}'
    rounded: '{rounded.window}'
    padding: '26px 30px 30px'
---

# Design System: MochiJS Client & Studio

## Overview

**Creative North Star: "The Candy Pocket Console"**

MochiJS rejects both sterile corporate white SaaS pages and gloomy neon-purple cyberpunk dashboards. Every surface treats software like a joyful, precision-molded handheld game console resting on a sunlit sugar-porcelain craft mat: approachable enough that a React developer feels at home in three seconds, yet disciplined enough to frame 60 FPS Signals, shader canvases, and Studio node hierarchies cleanly.

Visual hierarchy alternates deliberately between bright dotted Sugar Porcelain daylight for copy and prose and deep Berry Console stages (`#171126` in interactive showcases, darkening to `#0b0e14` in the desktop Studio workbench) where Mochi's Sakura Pink silhouette (`#f472b6` / `#fbcfe8`) and Candy Crimson controls stand out immediately. Every surface carries crisp Berry Ink outlines, physical press-down button travel, and strict WCAG AA contrast without losing charm.

**Key Characteristics:**

- Tactile handheld hardware geometry mixed cleanly with crisp IDE chrome, never identical repeated card boxes.
- Candy Primary reserved exclusively for interactive action buttons, active game cartridges, mascot cheeks, and primary conversion banners.
- Self-hosted expressiveness: `Bricolage Grotesque` display energy paired with `Figtree` body legibility and `JetBrains Mono` strictly for code, CLI commands, and real-time Signal telemetry.
- Mochi Mascot ownership: rounded pastel silhouette (`#fdf2f8` highlight to `#f472b6` base) with a crisp `#171126` / `#fff7fa` contour, directional eyes, crimson blush, and squash-and-stretch spring physics.

## Colors

Warm porcelain daylight surrounds dark Berry interactive bays, keeping Candy accents disciplined and high-contrast.

### Primary

- **Candy Raspberry** (`#be123c` / `oklch(48% 0.19 14)`): Accessible high-contrast interactive fill for primary CTAs, active hardware switches, selected hierarchy nodes, Finale banner surfaces with pure white copy, and inline accent headline emphasis on porcelain (`>5.5:1` AA contrast). Hover darkens cleanly to **Deep Raspberry** (`#9f1239`).
- **Candy Crimson** (`#e11d48` / `oklch(58% 0.23 15)`): Bright signature highlight for Candy particles, Studio selection highlights (`--crimson-9`), scrollbars, slider thumbs, window status dots, and non-text vector strokes. Never set small light body text on bright `#e11d48` or `#e11d48` text on `#fff7fa`; promote text-bearing roles to Candy Raspberry (`#be123c`).

### Secondary

- **Sakura Pink** (`#f472b6` / `oklch(72% 0.17 347)`): Secondary mascot shading, subtle desk radial bloom (`20%` alpha), syntax keywords in dark code bays, carets, and link underlines.
- **Sakura Mochi** (`#fbcfe8` / `oklch(89% 0.08 345)`): Pale mascot highlight, CLI command text inside Berry bays, and dark-mode inspector labels.
- **Soda Cyan & Soda Mint** (`#0891b2` / `#cffafe` / `#0e7490`): Secondary technical badge accent for tilted console stickers (`Playable TSX Demo`), pipeline Signal chips (`Signal<T>`), and JSX component tags inside syntax plates.
- **Lemon Fizz** (`#fbbf24` / `oklch(84% 0.16 84)`): Collectible star tokens, PointLight swatches, string literals, and active toggle indicator diamonds.

### Neutral

- **Sugar Porcelain** (`#fff7fa`): Primary daylight page field layered under a subtle `24px` Berry dot-matrix (`rgba(23, 17, 38, 0.085)`).
- **Porcelain Soft** (`#fcf0f5`): Soft warm rose surface for standalone starter template launchers and footer tracks.
- **Berry Console & Berry Chassis** (`#171126` / `#1e1633` / `#141026`): Primary dark stage ink, interactive console shells, cartridge decks, Studio IDE frames, and headline typography on porcelain.
- **Studio Void** (`#0b0e14`): Deeper neutral dark mode canvas used specifically inside the long-session Mochi Studio desktop workbench (`packages/studio`).
- **Muted Plum** (`#524468`): Secondary body copy, nav items, and metadata descriptions on daylight grounds.

### Named Rules

**The Readable Candy Rule.** Bright Candy Crimson (`#e11d48`) owns pure strokes, stars, slider thumbs, and vector flourishes; any text over Crimson or Crimson text over Porcelain steps down in lightness to Candy Raspberry (`#be123c`) so contrast stays comfortably above `4.5:1`.

**The Signal Monospace Rule.** Reserve `JetBrains Mono` and phosphor colors strictly for actual TSX snippets, CLI pills, line numbers, and Signal telemetry (`60 FPS`, coordinates). Never set marketing labels, stickers, or section headings in monospace.

## Typography

**Display Font:** `Bricolage Grotesque` (with `system-ui, sans-serif` fallback)
**Body Font:** `Figtree` (with `system-ui, sans-serif` fallback)
**Label/Mono Font:** `JetBrains Mono` (with `ui-monospace, monospace` fallback)

**Character:** Quirky, high-personality optical ink traps in `Bricolage Grotesque` give headlines handmade arcade box-art confidence, balanced by crisp geometric `Figtree` prose and tabular `JetBrains Mono` readouts that never jump horizontally while frame counters tick.

### Hierarchy

- **Display** (`800`, `clamp(2.85rem, 5.1vw, 4.45rem)`, `0.96` line-height, `-0.032em` tracking): Above-the-fold hero hook (`text-wrap: balance`).
- **Headline** (`800`, `clamp(2rem, 3.6vw, 3rem)`, `1.04` line-height, `-0.032em` tracking): Section titles on open porcelain.
- **Title** (`700`, `1.06rem–1.55rem`, `1.2` line-height): Cartridge titles, Inspector headings, Studio sub-panels, and window titles.
- **Body** (`400`, `1.0625rem` / `17px`, `1.55` line-height, `54ch–65ch` measure, `text-wrap: pretty`): Narrative copy and descriptions.
- **Label** (`700`, `0.72rem–0.86rem`, `font-variant-numeric: tabular-nums`): CLI pills, hardware toggle labels, Signal telemetry, and TSX inspector rows.

### Named Rules

**The Tight-Above, Even-Measure Rule.** Keep body paragraphs capped between `48ch` and `54ch` for Figtree proportions (`<=75` rendered characters per line), apply `text-wrap: pretty` to eliminate single-word stragglers, and maintain generous `86px` upper section spacing above headings while keeping intro gaps tighter (`14px`–`34px`).

## Layout

Single central container (`max-width: 1220px`, `28px` desktop gutter, `18px` mobile gutter) arranged across intentionally varied section rhythms rather than repeating stacked boxes:

1. Asymmetric `0.92fr : 1.08fr` hero pairing headline + CTAs directly against the interactive **Candy Pocket Console**.
2. Flat two-piece **Cartridge Deck** (`290px : 1fr`) where notched white cartridges sit directly on Porcelain beside a unified dark Workbench stage, eliminating outer container nesting.
3. Full-width framed **Studio IDE Window** (`0.92fr : 1.08fr` split divided cleanly by an internal `2px` hairline border rather than inner card boxes).
4. Asymmetric **Editorial + Starter Pak** split (`1.05fr : 0.95fr`) pairing unboxed open porcelain storytelling + SVG pipeline flow on the left with a single compact starter selector on the right.
5. Full-width bold Candy Raspberry finale banner anchored by peeking Mochi.

Below `980px`, multi-column splits stack to single columns with `min-width: 0` on every grid child (`overflow-x: clip` on root), and the topbar wraps navigation links cleanly into a full-width sub-row instead of hiding navigation on mobile.

## Elevation & Depth

MochiJS pairs **uniform `2px–3px` Berry Ink outlines** with **layered dark blurred contact shadows**. Surfaces lift softly off the sugar-porcelain desk rather than relying on harsh unblurred ink blocks or glowing dark-mode neon halos. Internal splits (workbench code vs. animated playground, Studio hierarchy vs. inspector properties) separate solely via `2px solid #352954` hairline dividers instead of nested inner cards.

### Shadow Vocabulary

- **Tactile Toy Shadow** (`box-shadow: 0 3px 2px rgba(23, 17, 38, 0.18), 0 14px 28px rgba(23, 17, 38, 0.12)`): Applied to resting interactive controls, standalone cartridges, and compact starter boxes. Collapses cleanly on `:active` to `0 1px 2px rgba(23, 17, 38, 0.22)` as the element depresses `2px`.
- **Console Stage Shadow** (`box-shadow: 0 5px 4px rgba(11, 7, 20, 0.24), 0 22px 44px rgba(23, 17, 38, 0.22)`): Applied to flagship dark hardware bezels, the Workbench stage bay, the Studio IDE window, and the finale banner.
- **Flat Pressed Key** (`box-shadow: 0 2px 2px rgba(13, 9, 23, 0.65)` -> `none` on `:active`): Tight switch-travel depth for console D-pad arms and action buttons.

### Named Rules

**The Uniform Outline Rule.** Never apply thicker asymmetrical single-sided borders (such as a `6px` `border-bottom` wedge) on rounded corners; keep stroke width uniform (`2px`–`3px`) around every curved perimeter and express pressable depth purely via blurred contact shadows and `translateY` travel.

**The Flat-Interior Rule.** Inside any hardware deck or IDE frame, divide sub-panes with dashed or solid `1.5px–2px` divider lines rather than wrapping inner sections inside secondary rounded bordered cards.

## Shapes

Shape radius intentionally differentiates **what kind of object a surface is**:

- **Candy Pocket Console Shell (`34px` radius / `24px` mobile):** Deep organic handheld silhouette framing a `20px`-radius `16:10` active stage screen.
- **Cartridge Deck Bay (`22px` radius):** Rounded workbench hardware bay docked beside chamfered tactile cartridge slabs (`16px` radius) featuring notched top grip grooves (`::before` pill indent).
- **Studio IDE Window (`16px` radius):** Tighter architectural tool geometry with a flat titlebar divider (`10px 20px`) separating Mac/desktop traffic-light dots from the scene inspector.
- **Buttons, CLI Pills & Controls (`14px` standard buttons, `10px` D-pad arms & inputs, `999px` pill switches, compact header CTA & console sticker).**

## Components

### Buttons

Friendly rounded corners (`14px`) with sturdy `2px` Berry Ink outlines and physical `2px` push-down release.

- **Shape:** Standard action rectangle (`14px` radius), compact navigation pills (`999px`).
- **Primary:** Solid Candy Raspberry fill (`#be123c`), crisp `#ffffff` bold copy, `14px 22px` padding, **Tactile Toy Shadow**.
- **Hover / Focus:** Translates `-2px` vertically and deepens to `#9f1239`; focus displays a `3px` high-contrast `#be123c` outline with `3px` offset. Active depresses `+2px` downward.
- **Secondary & Dark:** Pure white (`#ffffff`) with Berry Ink copy warming to Sakura Mist (`#fdebf2`) on hover, or Berry Console (`#171126`) with Porcelain text for contrast against red finale surfaces.

### Chips & Hardware Switches

Tactile hardware mode toggles and rotated status badges.

- **Hardware Switch (`.hw-switch`):** Full pill (`999px`), Dark Berry `#231b38` with `#46376b` border and rotated `2px`-radius pip indicator (`#94a3b8` idle -> `#fbbf24` active diamond beside Candy Raspberry `#be123c` active fill).
- **Tilted Vinyl Sticker (`.console-sticker`):** Attached only directly to a hardware object corner (e.g., `-2.5deg` tilt over `.pocket-console`), set in Display Sans `Bricolage Grotesque` on Soda Mint (`#cffafe`) with `#0e7490` ink.

### Cards / Containers

Single-shell hardware frames paired directly on Porcelain without card-inside-card nesting.

- **Workbench Bay:** Open `.cartridge-tab` buttons side-by-side with one Berry Ink `.workbench-stage` (`22px` radius, `24px 26px` padding).
- **Studio IDE Window:** `16px` radius container with top windowbar and hairline-split node list (`#231a3a` selectable rows) + inspector pane.

### Inputs / Fields

Clean monospace inputs inside dark inspect bays.

- **Style:** `#120d22` recessed ink well, `1.5px` `#4c3b72` stroke, `10px` radius, `10px 12px` padding, Sakura Pink (`#f472b6`) insertion caret (`caret-color`), custom Crimson range slider accent (`accent-color`).

### Navigation

Sticky frosted daylight topbar (`rgba(255, 247, 250, 0.92)` + `10px` blur, `2px` bottom rule).

- **Mobile & Desktop Continuity:** Inline horizontal links highlight cleanly in Candy Raspberry on hover. Below `980px`, links reflow into an indented sub-strip beneath the logo and compact CTA pill so zero links disappear on small viewports.

### Candy Pocket Console (Signature Component)

Playable `16:10` canvas stage featuring checkered courtyard tiles, optional dynamic pink/crimson `PointLight` radial aura, CRT scanline overlay, spinning Lemon Fizz candy star pickups, squash-and-stretch Mochi mascot with pointer/velocity eye tracking, `3x3` cross D-pad inline SVG controls (`34px` tracks + tactile center hub), full-width Candy Raspberry `BOUNCE [SPACE]` bar, and `2x2` live hardware toggles.

## Do's and Don'ts

### Do:

- **Do** keep `4.5:1+` contrast everywhere by pairing white text exclusively with Candy Raspberry (`#be123c`) or darker Berry Ink surfaces (`#171126`), reserving bright `#e11d48` for vectors, borders, particles, and icons.
- **Do** author inline SVGs with rounded caps/joins (`2.2px–2.6px` stroke) for stars, arrows, and D-pad chevrons matching button icons cleanly.
- **Do** keep frame-ticked HUD readouts (`FPS`, star counts, positions, speed labels) in `font-variant-numeric: tabular-nums` and maintain `caret-color: #f472b6` inside dark text inputs.
- **Do** preserve visual variety across sections (handheld console -> open cartridge bay -> framed IDE window -> open editorial + launcher -> finale banner).
- **Do** keep reduced-motion fallbacks intact (`transition-duration: 0.01ms` inside `prefers-reduced-motion`).

### Don't:

- **Don't** add zero-offset colored neon shadows (`box-shadow: 0 0 8px ...`) or glow halos onto LED dots, badges, or dark containers.
- **Don't** place kickers or eyebrows above headings, invent gradient-filled headlines, or use Unicode arrows/stars (`←`, `★`, `->`) where SVG icons belong.
- **Don't** nest bordered rounded cards inside outer bordered rounded cards; split interior workbenches cleanly with `1.5px–2px` border dividers.
- **Don't** hide top navigation links outright on mobile viewports (`< 980px`); reflow them into a compact header row.
- **Don't** set marketing stickers, section labels, or hero headlines in monospace fonts.
