import { useFrame, useInput, useMemo, useRef } from './reconciler.js';
import { type Signal, createSignal } from './signals.js';

/** Four cardinal directions used in grid-locked RPG movement. */
export type CardinalDirection = 'up' | 'down' | 'left' | 'right';

/** Configuration accepted by {@link createGridMovement} and {@link useGridMovement}. */
export interface GridMovementOptions {
  /** Pixel width and height of one grid tile (default `32`). */
  readonly tileSize?: number;
  /** Starting integer tile X coordinate (default `0`). */
  readonly initialTileX?: number;
  /** Starting integer tile Y coordinate (default `0`). */
  readonly initialTileY?: number;
  /** Initial facing orientation (default `'down'`). */
  readonly initialFacing?: CardinalDirection;
  /** Movement speed in tiles per second (default `4.5`). */
  readonly tilesPerSecond?: number;
  /** Hold threshold in seconds when turning before committing a tile step (default `0.08`). */
  readonly turnDelaySeconds?: number;
  /** Optional collision guard returning `false` when a target tile is impassable. */
  readonly canEnterTile?: (tileX: number, tileY: number, dir: CardinalDirection) => boolean;
  /** Invoked when a step finishes cleanly onto a new tile center. */
  readonly onStepComplete?: (tileX: number, tileY: number, dir: CardinalDirection) => void;
  /** Invoked when movement into a blocked tile bumps into an obstacle. */
  readonly onBump?: (dir: CardinalDirection, targetTileX: number, targetTileY: number) => void;
}

/** Reactive grid movement controller exposing tile & interpolated pixel Signals. */
export interface GridMovementController {
  readonly pixelX: Signal<number>;
  readonly pixelY: Signal<number>;
  readonly tileX: Signal<number>;
  readonly tileY: Signal<number>;
  readonly facing: Signal<CardinalDirection>;
  readonly isMoving: Signal<boolean>;
  step(dtSeconds: number, inputDir: CardinalDirection | null): void;
  snapToTile(tileX: number, tileY: number): void;
}

function deltaForDirection(dir: CardinalDirection): { dx: number; dy: number } {
  switch (dir) {
    case 'up':
      return { dx: 0, dy: -1 };
    case 'down':
      return { dx: 0, dy: 1 };
    case 'left':
      return { dx: -1, dy: 0 };
    case 'right':
      return { dx: 1, dy: 0 };
  }
}

/**
 * Normalizes 2D directional axes `(dx, dy)` onto the unit circle so 8-directional
 * diagonal movement never moves faster than cardinal movement.
 */
export function normalizeInputAxes(
  dx: number,
  dy: number,
): { readonly x: number; readonly y: number } {
  const len = Math.hypot(dx, dy);
  if (len <= 0) return { x: 0, y: 0 };
  return len > 1 ? { x: dx / len, y: dy / len } : { x: dx, y: dy };
}

/**
 * Creates a Pokémon-style 4-directional tile-locked movement state machine with
 * turn-in-place delay, smooth tile interpolation, continuous walk chaining, and bump events.
 */
export function createGridMovement(options: GridMovementOptions = {}): GridMovementController {
  const tileSize = options.tileSize ?? 32;
  const tilesPerSecond = Math.max(0.5, options.tilesPerSecond ?? 5.2);
  const turnDelay = Math.max(0, options.turnDelaySeconds ?? 0.055);
  const chainWindow = 0.14;
  const bumpCooldown = 0.35;

  let curTileX = options.initialTileX ?? 0;
  let curTileY = options.initialTileY ?? 0;
  let startTileX = curTileX;
  let startTileY = curTileY;
  let targetTileX = curTileX;
  let targetTileY = curTileY;
  let moving = false;
  let progress = 0;
  let turnElapsed = 0;
  let waitingTurn = false;
  let chainTimer = 0;
  let bumpTimer = 0;
  let bumpedOnCurrentPress = false;

  const pixelX = createSignal(curTileX * tileSize);
  const pixelY = createSignal(curTileY * tileSize);
  const tileX = createSignal(curTileX);
  const tileY = createSignal(curTileY);
  const facing = createSignal<CardinalDirection>(options.initialFacing ?? 'down');
  const isMoving = createSignal(false);

  const tryBeginStep = (dir: CardinalDirection): boolean => {
    const { dx, dy } = deltaForDirection(dir);
    const nextX = curTileX + dx;
    const nextY = curTileY + dy;

    if (options.canEnterTile && !options.canEnterTile(nextX, nextY, dir)) {
      if (!bumpedOnCurrentPress || bumpTimer >= bumpCooldown) {
        bumpedOnCurrentPress = true;
        bumpTimer = 0;
        options.onBump?.(dir, nextX, nextY);
      }
      return false;
    }

    bumpedOnCurrentPress = false;
    startTileX = curTileX;
    startTileY = curTileY;
    targetTileX = nextX;
    targetTileY = nextY;
    curTileX = nextX;
    curTileY = nextY;
    tileX.value = nextX;
    tileY.value = nextY;
    progress = 0;
    moving = true;
    isMoving.value = true;
    return true;
  };

  const controller: GridMovementController = {
    pixelX,
    pixelY,
    tileX,
    tileY,
    facing,
    isMoving,

    snapToTile(tx: number, ty: number): void {
      curTileX = tx;
      curTileY = ty;
      startTileX = tx;
      startTileY = ty;
      targetTileX = tx;
      targetTileY = ty;
      moving = false;
      progress = 0;
      isMoving.value = false;
      tileX.value = tx;
      tileY.value = ty;
      pixelX.value = tx * tileSize;
      pixelY.value = ty * tileSize;
    },

    step(dtSeconds: number, inputDir: CardinalDirection | null): void {
      let remainingDt = Math.max(0, dtSeconds);
      if (bumpTimer < bumpCooldown) {
        bumpTimer += remainingDt;
      }

      if (moving) {
        chainTimer = chainWindow;
        const deltaProgress = remainingDt * tilesPerSecond;
        progress += deltaProgress;
        if (progress < 1) {
          pixelX.value = (startTileX + (targetTileX - startTileX) * progress) * tileSize;
          pixelY.value = (startTileY + (targetTileY - startTileY) * progress) * tileSize;
          return;
        }

        // Arrived cleanly at target tile center; preserve chain window for seamless cornering
        const overshootSeconds = (progress - 1) / tilesPerSecond;
        moving = false;
        progress = 0;
        isMoving.value = false;
        pixelX.value = targetTileX * tileSize;
        pixelY.value = targetTileY * tileSize;
        options.onStepComplete?.(targetTileX, targetTileY, facing.peek());
        remainingDt = overshootSeconds;
      } else {
        chainTimer = Math.max(0, chainTimer - remainingDt);
      }

      if (inputDir === null) {
        waitingTurn = false;
        turnElapsed = 0;
        bumpedOnCurrentPress = false;
        return;
      }

      if (inputDir !== facing.peek()) {
        // Turn immediately with 0ms pause when chaining corners; brief tap threshold only from standstill
        facing.value = inputDir;
        const effectiveTurnDelay = chainTimer > 0 ? 0 : turnDelay;
        waitingTurn = effectiveTurnDelay > 0;
        turnElapsed = remainingDt;
        bumpedOnCurrentPress = false;
        if (waitingTurn && turnElapsed < effectiveTurnDelay) {
          return;
        }
        waitingTurn = false;
        remainingDt = Math.max(0, turnElapsed - effectiveTurnDelay);
      } else if (waitingTurn) {
        turnElapsed += remainingDt;
        if (turnElapsed < turnDelay) {
          return;
        }
        waitingTurn = false;
        remainingDt = Math.max(0, turnElapsed - turnDelay);
      }

      if (tryBeginStep(inputDir) && remainingDt > 0) {
        const adv = Math.min(0.99, remainingDt * tilesPerSecond);
        progress = adv;
        pixelX.value = (startTileX + (targetTileX - startTileX) * progress) * tileSize;
        pixelY.value = (startTileY + (targetTileY - startTileY) * progress) * tileSize;
      }
    },
  };

  return controller;
}

const DIRECTION_KEYS: ReadonlyArray<{ dir: CardinalDirection; codes: readonly [string, string] }> =
  [
    { dir: 'up', codes: ['ArrowUp', 'KeyW'] },
    { dir: 'down', codes: ['ArrowDown', 'KeyS'] },
    { dir: 'left', codes: ['ArrowLeft', 'KeyA'] },
    { dir: 'right', codes: ['ArrowRight', 'KeyD'] },
  ];

/**
 * Declarative Mochi hook binding keyboard WASD / Arrow input to a Pokémon-style
 * 4-directional {@link GridMovementController} updated via `useFrame`.
 */
export function useGridMovement(options: GridMovementOptions = {}): GridMovementController {
  const input = useInput();
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const controller = useMemo(
    () =>
      createGridMovement({
        ...(options.tileSize !== undefined ? { tileSize: options.tileSize } : {}),
        ...(options.initialTileX !== undefined ? { initialTileX: options.initialTileX } : {}),
        ...(options.initialTileY !== undefined ? { initialTileY: options.initialTileY } : {}),
        ...(options.initialFacing !== undefined ? { initialFacing: options.initialFacing } : {}),
        ...(options.tilesPerSecond !== undefined ? { tilesPerSecond: options.tilesPerSecond } : {}),
        ...(options.turnDelaySeconds !== undefined
          ? { turnDelaySeconds: options.turnDelaySeconds }
          : {}),
        canEnterTile: (tx, ty, dir) =>
          optionsRef.current.canEnterTile ? optionsRef.current.canEnterTile(tx, ty, dir) : true,
        onStepComplete: (tx, ty, dir) => optionsRef.current.onStepComplete?.(tx, ty, dir),
        onBump: (dir, tx, ty) => optionsRef.current.onBump?.(dir, tx, ty),
      }),
    [options.tileSize, options.tilesPerSecond, options.turnDelaySeconds],
  );
  const pressOrder = useMemo<CardinalDirection[]>(() => [], []);

  useFrame((dt) => {
    let fastTapDir: CardinalDirection | null = null;
    for (const entry of DIRECTION_KEYS) {
      const held = input.isKeyDown(entry.codes[0]) || input.isKeyDown(entry.codes[1]);
      const tapped = input.wasKeyPressed(entry.codes[0]) || input.wasKeyPressed(entry.codes[1]);
      const idx = pressOrder.indexOf(entry.dir);
      if (held && idx === -1) {
        pressOrder.push(entry.dir);
      } else if (!held && idx !== -1) {
        pressOrder.splice(idx, 1);
      }
      if (!held && tapped) {
        fastTapDir = entry.dir;
      }
    }

    const activeDir = pressOrder.length > 0 ? (pressOrder[pressOrder.length - 1] ?? null) : null;
    if (activeDir === null && fastTapDir !== null) {
      // Sub-frame fast click: rotate facing in place if differing, else commit 1 tile step.
      if (controller.facing.peek() !== fastTapDir) {
        controller.step(0, fastTapDir);
        controller.step(0, null);
      } else {
        controller.step(dt, fastTapDir);
      }
      return;
    }
    controller.step(dt, activeDir);
  });

  return controller;
}
