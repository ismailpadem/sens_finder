/** When a movement began, read from the timestamped mouse reports (spec section 11: MT and reaction time). */
import { TASKS, UNITS } from '../config';

/** Mouse reports in delivery order; the shape of the recorder's log. */
export interface EventsView {
  t: ArrayLike<number>;
  dx: ArrayLike<number>;
  dy: ArrayLike<number>;
  length: number;
}

/** The travel that makes a run of reports a movement, in counts at this DPI. */
export function movementGateCounts(dpi: number): number {
  const counts = (TASKS.MOVE_START_TRAVEL_MM / 10 / UNITS.CM_PER_INCH) * dpi;
  return Math.max(TASKS.MOVE_START_MIN_COUNTS, counts);
}

export interface MovementStart {
  /** Index of the first report of the movement. */
  index: number;
  /** Its timestamp. */
  t: number;
}

/**
 * The first movement among the reports [from, to).
 *
 * Reports closer together than TASKS.MOVE_IDLE_GAP_MS form a run. The first run whose net
 * travel reaches the gate is the movement, and it starts at the run's first report. A lone
 * count of tremor is a run that never reaches the gate.
 *
 * @param notBefore reports stamped earlier than this are ignored
 * @param gateCounts net travel that makes a run a movement
 */
export function findMovementStart(
  log: EventsView,
  from: number,
  to: number,
  notBefore: number,
  gateCounts: number,
): MovementStart | null {
  let runStart = -1;
  let previousT = 0;
  let netX = 0;
  let netY = 0;
  const end = Math.min(to, log.length);
  for (let i = Math.max(0, from); i < end; i++) {
    const dx = log.dx[i]!;
    const dy = log.dy[i]!;
    // A report without movement (a button change, for example) neither starts nor continues a run.
    if (dx === 0 && dy === 0) continue;
    const t = log.t[i]!;
    if (t < notBefore) continue;
    if (runStart < 0 || t - previousT >= TASKS.MOVE_IDLE_GAP_MS) {
      runStart = i;
      netX = 0;
      netY = 0;
    }
    previousT = t;
    netX += dx;
    netY += dy;
    if (Math.hypot(netX, netY) >= gateCounts) return { index: runStart, t: log.t[runStart]! };
  }
  return null;
}
