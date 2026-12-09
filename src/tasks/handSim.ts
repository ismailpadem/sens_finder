/**
 * For the unit tests only: mouse reports of a simulated hand. The hand's position is a sum of
 * smooth parts (a reach, tremor, drift); the mouse reports whole counts once per millisecond,
 * as a 1000 Hz mouse does.
 */
import type { EventsView } from './movement';

/** Position of one part of the hand's motion at time t, in counts. */
export type Motion = (t: number) => { x: number; y: number };

/** A reach with the bell-shaped speed profile of a minimum-jerk movement: `counts` along (ux, uy), from `startT`, lasting `durationMs`. */
export function reach(startT: number, durationMs: number, counts: number, ux = 1, uy = 0): Motion {
  return (t) => {
    const s = Math.min(1, Math.max(0, (t - startT) / durationMs));
    const p = counts * (10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5);
    return { x: p * ux, y: p * uy };
  };
}

/** A reach that creeps first: `creepCounts` at constant speed over `creepMs`, then the rest as a minimum-jerk movement. */
export function creepingReach(startT: number, creepMs: number, creepCounts: number, durationMs: number, counts: number): Motion {
  const main = reach(startT + creepMs, durationMs, counts - creepCounts);
  return (t) => {
    const s = Math.min(1, Math.max(0, (t - startT) / creepMs));
    return { x: creepCounts * s + main(t).x, y: 0 };
  };
}

/** Tremor: a sine of `amplitude` counts at `hz`, along the direction `angleDeg` (0 = to the right). */
export function tremor(amplitude: number, hz: number, phaseDeg = 0, angleDeg = 0): Motion {
  const a = (angleDeg * Math.PI) / 180;
  return (t) => {
    const p = amplitude * Math.sin((2 * Math.PI * hz * t) / 1000 + (phaseDeg * Math.PI) / 180);
    return { x: p * Math.cos(a), y: p * Math.sin(a) };
  };
}

/** A slow drift at constant speed, in counts per second. */
export function drift(xPerS: number, yPerS = 0): Motion {
  return (t) => ({ x: (xPerS * t) / 1000, y: (yPerS * t) / 1000 });
}

/** The reports of a hand between two times: one per millisecond in which the rounded position changed. */
export function record(fromT: number, toT: number, motions: readonly Motion[]): EventsView & { rows: Array<[number, number, number]> } {
  const at = (t: number): { x: number; y: number } => {
    let x = 0;
    let y = 0;
    for (const motion of motions) {
      const p = motion(t);
      x += p.x;
      y += p.y;
    }
    return { x: Math.round(x), y: Math.round(y) };
  };
  const rows: Array<[number, number, number]> = [];
  let last = at(fromT);
  for (let t = fromT + 1; t <= toT; t++) {
    const now = at(t);
    if (now.x !== last.x || now.y !== last.y) rows.push([t, now.x - last.x, now.y - last.y]);
    last = now;
  }
  return { rows, t: rows.map((r) => r[0]), dx: rows.map((r) => r[1]), dy: rows.map((r) => r[2]), length: rows.length };
}

/** Timestamp of the first report in which a motion on its own moves the mouse; for comparing with what was found. */
export function firstCount(fromT: number, toT: number, motion: Motion): number {
  const rows = record(fromT, toT, [motion]).rows;
  return rows.length > 0 ? rows[0]![0] : Number.NaN;
}
