/** Angles between view directions, the hit test and the shot error (spec sections 8 and 12). Pure functions. */
import { SCENE } from '../config';
import type { Direction } from './scene';

const RAD_PER_DEG = Math.PI / 180;

/** Unit vector of a direction: x to the right, y up, z forward at yaw 0. */
function unitVector(d: Direction): [number, number, number] {
  const yaw = d.yawDeg * RAD_PER_DEG;
  const pitch = d.pitchDeg * RAD_PER_DEG;
  const c = Math.cos(pitch);
  return [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c];
}

/** The true angle between two directions, in degrees. */
export function separationDeg(a: Direction, b: Direction): number {
  const [ax, ay, az] = unitVector(a);
  const [bx, by, bz] = unitVector(b);
  // atan2 of |a × b| and a · b keeps its digits for small angles, where acos loses them.
  const cross = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  return Math.atan2(cross, ax * bx + ay * by + az * bz) / RAD_PER_DEG;
}

/**
 * Ray–sphere intersection: does the line of sight pass through the target?
 * The target is the sphere the stage draws: centre at SCENE.TARGET_DISTANCE in the target's
 * direction, radius distance × sin(diameter / 2). The bullet goes exactly where the crosshair
 * points; there is no spread and no recoil.
 */
export function rayHitsTarget(aim: Direction, target: Direction, diameterDeg: number): boolean {
  const distance = SCENE.TARGET_DISTANCE;
  const radius = distance * Math.sin((diameterDeg / 2) * RAD_PER_DEG);
  const [dx, dy, dz] = unitVector(aim);
  const [tx, ty, tz] = unitVector(target);
  // Ray p = s·d from the camera, sphere |p − c| = r with c = distance·t: real roots when (d·c)² ≥ |c|² − r².
  const along = (dx * tx + dy * ty + dz * tz) * distance;
  if (along <= 0) return false;
  return along * along >= distance * distance - radius * radius;
}

export interface ShotError {
  /** Along the movement axis, from the target centre: positive went past it, negative stopped short. */
  alongDeg: number;
  /** Across the movement axis; positive is to the left of the direction of travel. */
  acrossDeg: number;
  /** Distance from the target centre. */
  totalDeg: number;
}

/**
 * Where the shot went, relative to the target centre. Yaw and pitch differences are taken as
 * plane coordinates, as spec section 12 prescribes: targets are near the horizon, and these
 * are also the coordinates the mouse moves in.
 * @param origin where the crosshair was when the target appeared; origin → target is the movement axis
 */
export function shotError(origin: Direction, target: Direction, aim: Direction): ShotError {
  const axisX = target.yawDeg - origin.yawDeg;
  const axisY = target.pitchDeg - origin.pitchDeg;
  const length = Math.hypot(axisX, axisY);
  const errorX = aim.yawDeg - target.yawDeg;
  const errorY = aim.pitchDeg - target.pitchDeg;
  const totalDeg = Math.hypot(errorX, errorY);
  if (length === 0) return { alongDeg: 0, acrossDeg: 0, totalDeg };
  const ux = axisX / length;
  const uy = axisY / length;
  return { alongDeg: errorX * ux + errorY * uy, acrossDeg: errorY * ux - errorX * uy, totalDeg };
}

/** The point at a planar distance and slope from an origin. side: 1 right, −1 left; slope is measured from horizontal. */
export function offsetDirection(origin: Direction, distanceDeg: number, slopeDeg: number, side: 1 | -1): Direction {
  const slope = slopeDeg * RAD_PER_DEG;
  return {
    yawDeg: origin.yawDeg + side * distanceDeg * Math.cos(slope),
    pitchDeg: origin.pitchDeg + distanceDeg * Math.sin(slope),
  };
}
