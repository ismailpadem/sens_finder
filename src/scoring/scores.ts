/**
 * The three sub-scores of a block (spec section 12), each from the block's units.
 *
 * Flick: throughput in bit/s after ISO 9241-9, with the RMS of the shot errors about the target
 * centre in place of their standard deviation, so that a constant overshoot counts as error too.
 * Tracking: 1 / mean angular error of steady following. Wide turn: 1 / median time in seconds.
 */
import { SCORING } from '../config';
import { median } from '../core/stats';
import type { BlockUnits, FlickUnit, TrackUnit, TurnUnit } from './units';

/** Which time a flick is divided by: from the launch to the shot, or from the target's appearance to the shot. */
export type TimeBasis = 'move' | 'total';

export interface SubScores {
  /** bit/s, with the movement time and with the total time. */
  flick: number | null;
  flickTotal: number | null;
  /** 1/degree. */
  tracking: number | null;
  /** 1/second. */
  turn: number | null;
}

/** RMS of the shot errors in target diameters: S_n of the spec, never below SCORING.MIN_SPREAD. */
export function flickSpread(units: readonly FlickUnit[]): number | null {
  if (units.length === 0) return null;
  let squares = 0;
  for (const unit of units) squares += unit.e * unit.e;
  return Math.max(SCORING.MIN_SPREAD, Math.sqrt(squares / units.length));
}

export function flickThroughput(units: readonly FlickUnit[], basis: TimeBasis): number | null {
  const spread = flickSpread(units);
  if (spread === null || units.length < SCORING.MIN_FLICK_TRIALS) return null;
  let bits = 0;
  let ms = 0;
  for (const unit of units) {
    const effectiveWidth = SCORING.EFFECTIVE_WIDTH_FACTOR * spread * unit.diameterDeg;
    bits += Math.log2(unit.reachDeg / effectiveWidth + 1);
    ms += basis === 'move' ? unit.moveMs : unit.totalMs;
  }
  return ms > 0 ? (bits / ms) * 1000 : null;
}

/** Mean angular error of steady following, in degrees. */
export function steadyErrorDeg(units: readonly TrackUnit[]): number | null {
  let error = 0;
  let ms = 0;
  for (const unit of units) {
    error += unit.errorDegMs;
    ms += unit.ms;
  }
  return ms >= SCORING.MIN_TRACK_MS ? error / ms : null;
}

export function trackingScore(units: readonly TrackUnit[]): number | null {
  const error = steadyErrorDeg(units);
  return error !== null && error > 0 ? 1 / error : null;
}

export function turnScore(units: readonly TurnUnit[]): number | null {
  if (units.length < SCORING.MIN_TURNS) return null;
  const ms = median(units.map((unit) => unit.totalMs));
  return ms !== null && ms > 0 ? 1000 / ms : null;
}

export function scoreUnits(units: BlockUnits): SubScores {
  return {
    flick: flickThroughput(units.flick, 'move'),
    flickTotal: flickThroughput(units.flick, 'total'),
    tracking: trackingScore(units.track),
    turn: turnScore(units.turn),
  };
}

export type SubScoreName = 'flick' | 'tracking' | 'turn';

/** The flick score for a time basis, and the other two. */
export function pick(scores: SubScores, name: SubScoreName, basis: TimeBasis): number | null {
  if (name === 'flick') return basis === 'move' ? scores.flick : scores.flickTotal;
  return scores[name];
}

const NAMES: readonly SubScoreName[] = ['flick', 'tracking', 'turn'];

/**
 * Composite score of every block of one session: each sub-score is divided by its mean over
 * the session's blocks, which brings it to about 1, and the three are added with their weights.
 * A block that lacks a sub-score gets no composite and does not enter the means.
 */
export function compositeScores(
  blocks: readonly SubScores[],
  basis: TimeBasis = 'move',
  weights: Readonly<Record<SubScoreName, number>> = SCORING.WEIGHTS,
): Array<number | null> {
  const complete = blocks.map((scores) => NAMES.every((name) => pick(scores, name, basis) !== null));
  const count = complete.filter(Boolean).length;
  if (count === 0) return blocks.map(() => null);
  const means = {} as Record<SubScoreName, number>;
  for (const name of NAMES) {
    let sum = 0;
    blocks.forEach((scores, i) => {
      if (complete[i]) sum += pick(scores, name, basis)!;
    });
    means[name] = sum / count;
  }
  const weightSum = NAMES.reduce((sum, name) => sum + weights[name], 0);
  return blocks.map((scores, i) => {
    if (!complete[i]) return null;
    let composite = 0;
    for (const name of NAMES) composite += (weights[name] / weightSum) * (pick(scores, name, basis)! / means[name]);
    return composite;
  });
}
