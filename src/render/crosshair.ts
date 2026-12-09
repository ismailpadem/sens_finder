/**
 * Crosshair geometry (spec section 8). The crosshair is drawn into the same buffer as the
 * scene, so a stretched picture stretches it too. Pure function; the engine turns the
 * rectangles into meshes.
 */
import { DISPLAY } from '../config';

export interface CrosshairShape {
  /** Arm length, gap and thickness in pixels at DISPLAY.CROSSHAIR_REFERENCE_HEIGHT. */
  length: number;
  gap: number;
  thickness: number;
  dot: boolean;
}

/** Axis-aligned rectangle in buffer pixels, measured from the centre of the picture, y up. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Sizes scale with the height of the drawing buffer and are snapped to whole pixels,
 * so every edge lies on a pixel boundary and stays sharp.
 */
export function crosshairRects(shape: CrosshairShape, bufferHeight: number): Rect[] {
  const scale = bufferHeight / DISPLAY.CROSSHAIR_REFERENCE_HEIGHT;
  const t = Math.max(1, Math.round(shape.thickness * scale));
  const length = Math.max(0, Math.round(shape.length * scale));
  const gap = Math.max(0, Math.round(shape.gap * scale));
  // The centre block is t × t pixels. With an odd thickness it sits half a pixel off centre.
  const lo = -Math.floor(t / 2);
  const hi = lo + t;
  const rects: Rect[] = [];
  if (length > 0) {
    rects.push({ x: hi + gap, y: lo, width: length, height: t }); // right
    rects.push({ x: lo - gap - length, y: lo, width: length, height: t }); // left
    rects.push({ x: lo, y: hi + gap, width: t, height: length }); // up
    rects.push({ x: lo, y: lo - gap - length, width: t, height: length }); // down
  }
  if (shape.dot) rects.push({ x: lo, y: lo, width: t, height: t });
  return rects;
}
