/**
 * The colour of the test targets follows the crosshair's: the crosshair has to stand out on the
 * target it is aimed at. Orange is kept whenever it is far enough from the crosshair's colour;
 * otherwise the candidate furthest from it is taken.
 */
import { SCENE } from '../config';

/** sRGB (0xrrggbb) to CIE L*a*b*, D65. */
export function labOf(rgb: number): [number, number, number] {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = linear((rgb >> 16) & 255);
  const g = linear((rgb >> 8) & 255);
  const b = linear(rgb & 255);
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const fy = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const fz = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Colour difference (CIE76): about 2 is just visible, 100 is as far apart as two strong colours get. */
export function colorDistance(a: number, b: number): number {
  const [l1, a1, b1] = labOf(a);
  const [l2, a2, b2] = labOf(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

const parseHex = (color: string): number | null => (/^#[0-9a-fA-F]{6}$/.test(color) ? Number.parseInt(color.slice(1), 16) : null);

/** @param crosshairColor '#rrggbb', as stored in the profile */
export function pickTargetColor(crosshairColor: string): number {
  const crosshair = parseHex(crosshairColor);
  const [preferred, ...others] = SCENE.TARGET_COLORS;
  if (crosshair === null || colorDistance(crosshair, preferred) >= SCENE.TARGET_COLOR_MIN_DISTANCE) return preferred;
  let best: number = preferred;
  let bestDistance = colorDistance(crosshair, preferred);
  for (const candidate of others) {
    const distance = colorDistance(crosshair, candidate);
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}
