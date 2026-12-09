/**
 * Display modes (spec section 8): where the picture sits on the screen and at what
 * resolution it is rendered. Pure functions.
 */
import { DISPLAY } from '../config';

export type AspectMode = '16:9' | '16:10' | '4:3-bars' | '4:3-stretched';

export const ASPECT_MODES: readonly AspectMode[] = ['4:3-stretched', '4:3-bars', '16:10', '16:9'];

/** Width / height the camera renders with. A stretched picture still uses a 4:3 camera. */
export function cameraAspect(mode: AspectMode): number {
  switch (mode) {
    case '16:9':
      return 16 / 9;
    case '16:10':
      return 16 / 10;
    case '4:3-bars':
    case '4:3-stretched':
      return 4 / 3;
  }
}

export interface ViewLayout {
  /** Size of the picture on screen, in CSS pixels. Centred in the container. */
  cssWidth: number;
  cssHeight: number;
  /** Size of the drawing buffer, in device pixels. */
  bufferWidth: number;
  bufferHeight: number;
  cameraAspect: number;
  /** Horizontal stretch of the picture on screen relative to how it was rendered. 1 means none. */
  stretchX: number;
}

/**
 * @param containerWidth  available width in CSS pixels (the screen, when fullscreen)
 * @param containerHeight available height in CSS pixels
 * @param devicePixelRatio device pixels per CSS pixel
 * @param internalResolution rendering resolution for the 4:3 modes; null renders at the display's own resolution
 */
export function computeLayout(
  mode: AspectMode,
  containerWidth: number,
  containerHeight: number,
  devicePixelRatio: number,
  internalResolution: readonly [number, number] | null = DISPLAY.DEFAULT_INTERNAL_RESOLUTION,
): ViewLayout {
  const aspect = cameraAspect(mode);
  const w = Math.max(1, containerWidth);
  const h = Math.max(1, containerHeight);

  let cssWidth: number;
  let cssHeight: number;
  if (mode === '4:3-stretched') {
    cssWidth = w;
    cssHeight = h;
  } else if (w / h > aspect) {
    cssHeight = h;
    cssWidth = h * aspect;
  } else {
    cssWidth = w;
    cssHeight = w / aspect;
  }

  const is43 = mode === '4:3-bars' || mode === '4:3-stretched';
  let bufferWidth: number;
  let bufferHeight: number;
  if (is43 && internalResolution) {
    bufferWidth = internalResolution[0];
    bufferHeight = internalResolution[1];
  } else {
    // Native resolution of the picture's own shape: for the stretched mode that is a 4:3 buffer as tall as the screen.
    bufferHeight = Math.max(1, Math.round(cssHeight * devicePixelRatio));
    bufferWidth = Math.max(1, Math.round(bufferHeight * aspect));
  }

  return {
    cssWidth,
    cssHeight,
    bufferWidth,
    bufferHeight,
    cameraAspect: aspect,
    stretchX: cssWidth / cssHeight / aspect,
  };
}
