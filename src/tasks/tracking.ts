/**
 * Tracking task (spec section 11, C): one round.
 *
 * The target moves left and right along the horizon and reverses at random moments. Its
 * position is a function of time alone, fixed by the round's path, so it does not depend on
 * the frame rate. Measured over the scored part of the round: the time-weighted mean angle
 * between the crosshair and the target centre, and the share of time the crosshair is on the target.
 */
import { TASKS } from '../config';
import type { InputCore, MoveInfo } from '../input/inputCore';
import { rayHitsTarget, separationDeg } from './geometry';
import type { Rng } from './rng';
import type { Direction, SceneModel } from './scene';
import type { TrackKnot, TrackRoundRecord, TrialFlag } from './types';

/** One leg of a path: a constant speed held for a time. The direction alternates from leg to leg. */
export interface TrackLeg {
  speedDegPerS: number;
  ms: number;
}

/**
 * `count` durations within the leg range that add up to exactly `totalMs`: drawn uniformly,
 * then scaled to the total, and drawn again when the scaling pushes one out of the range.
 */
function splitDuration(rng: Rng, totalMs: number, count: number): number[] {
  const [minLeg, maxLeg] = TASKS.TRACK_LEG_MS;
  for (let attempt = 0; attempt < 200; attempt++) {
    const drawn = Array.from({ length: count }, () => rng.uniform(minLeg, maxLeg));
    const scale = totalMs / drawn.reduce((sum, ms) => sum + ms, 0);
    const scaled = drawn.map((ms) => ms * scale);
    if (scaled.every((ms) => ms >= minLeg && ms <= maxLeg)) return scaled;
  }
  return Array.from({ length: count }, () => totalMs / count);
}

function drawLegs(rng: Rng, totalMs: number): TrackLeg[] {
  const [minSpeed, maxSpeed] = TASKS.TRACK_SPEED_DEG_PER_S;
  const [minLeg, maxLeg] = TASKS.TRACK_LEG_MS;
  const count = Math.max(1, Math.round(totalMs / ((minLeg + maxLeg) / 2)));
  return splitDuration(rng, totalMs, count).map((ms) => ({ speedDegPerS: rng.uniform(minSpeed, maxSpeed), ms }));
}

/**
 * The legs of the scored part of one round. Their durations add up to exactly the scored time.
 * The blocks of a session use the same legs, in another order each time (spec section 13).
 */
export function planTrackLegs(rng: Rng): TrackLeg[] {
  return drawLegs(rng, TASKS.TRACK_ROUND_MS - TASKS.TRACK_UNSCORED_MS);
}

/**
 * Knots of the piecewise-linear velocity for legs run in the given order, starting in the given
 * direction. Around each reversal the velocity goes linearly from one leg's value to the
 * next's, through zero: the short slowdown at the turn. Offsets follow by exact integration.
 */
function knotsOf(legs: readonly TrackLeg[], first: 1 | -1): TrackKnot[] {
  const half = TASKS.TRACK_TURN_MS / 2;
  const knots: TrackKnot[] = [{ tMs: 0, velocityDegPerS: first * legs[0]!.speedDegPerS, offsetDeg: 0 }];
  let endMs = 0;
  let direction = first;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    const next = legs[i + 1];
    endMs += leg.ms;
    const velocity = direction * leg.speedDegPerS;
    if (next) {
      knots.push({ tMs: endMs - half, velocityDegPerS: velocity, offsetDeg: 0 });
      knots.push({ tMs: endMs + half, velocityDegPerS: -direction * next.speedDegPerS, offsetDeg: 0 });
    } else {
      knots.push({ tMs: endMs, velocityDegPerS: velocity, offsetDeg: 0 });
    }
    direction = direction === 1 ? -1 : 1;
  }
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    b.offsetDeg = a.offsetDeg + ((a.velocityDegPerS + b.velocityDegPerS) / 2) * ((b.tMs - a.tMs) / 1000);
  }
  return knots;
}

/** The furthest the target gets from where the round began: at a reversal, or at the end. */
function farthestOffsetDeg(knots: readonly TrackKnot[]): number {
  let farthest = 0;
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    farthest = Math.max(farthest, Math.abs(b.offsetDeg));
    if (a.velocityDegPerS * b.velocityDegPerS < 0) {
      const zeroMs = a.tMs + ((b.tMs - a.tMs) * a.velocityDegPerS) / (a.velocityDegPerS - b.velocityDegPerS);
      farthest = Math.max(farthest, Math.abs(a.offsetDeg + (a.velocityDegPerS * (zeroMs - a.tMs)) / 2000));
    }
  }
  return farthest;
}

/**
 * The path of one round from the legs of its scored part: a lead-in of its own for the
 * unscored time, then the legs in a random order, starting to the left or to the right at
 * random. Orders are tried until the target stays near where the round began; should none
 * do, the one that strays least is taken.
 */
export function arrangeTrackPath(legs: readonly TrackLeg[], rng: Rng): TrackKnot[] {
  let best: TrackKnot[] | null = null;
  let bestOffset = Number.POSITIVE_INFINITY;
  for (let attempt = 0; attempt < TASKS.TRACK_ARRANGE_TRIES; attempt++) {
    const order = [...drawLegs(rng, TASKS.TRACK_UNSCORED_MS), ...rng.shuffle(legs.slice())];
    const knots = knotsOf(order, rng.sign());
    const offset = farthestOffsetDeg(knots);
    if (offset <= TASKS.TRACK_MAX_OFFSET_DEG) return knots;
    if (offset < bestOffset) {
      best = knots;
      bestOffset = offset;
    }
  }
  return best!;
}

/** A path for one round that stands alone: its own legs, arranged. */
export function planTrackPath(rng: Rng): TrackKnot[] {
  return arrangeTrackPath(planTrackLegs(rng), rng);
}

/** Where the target is at a time since the round began; positive is to the right of the centre. */
export function trackOffsetDeg(knots: readonly TrackKnot[], tMs: number): number {
  const first = knots[0];
  if (!first || tMs <= first.tMs) return first ? first.offsetDeg : 0;
  for (let i = 1; i < knots.length; i++) {
    const b = knots[i]!;
    if (tMs > b.tMs) continue;
    const a = knots[i - 1]!;
    const span = (b.tMs - a.tMs) / 1000;
    const tau = (tMs - a.tMs) / 1000;
    const acceleration = span > 0 ? (b.velocityDegPerS - a.velocityDegPerS) / span : 0;
    return a.offsetDeg + a.velocityDegPerS * tau + 0.5 * acceleration * tau * tau;
  }
  // Past the last knot the target keeps its last velocity.
  const last = knots[knots.length - 1]!;
  return last.offsetDeg + (last.velocityDegPerS * (tMs - last.tMs)) / 1000;
}

export class TrackRound {
  done = false;
  /** Tracking has nothing to say about single trials. */
  readonly note = '';
  record: TrackRoundRecord | null = null;

  private centre: Direction = { yawDeg: 0, pitchDeg: 0 };
  private startT: number | null = null;
  private elapsedMs = 0;
  private targetYawDeg = 0;
  private eventStart = 0;
  private scoredMs = 0;
  private errorSum = 0;
  private onTargetMs = 0;
  private maxFrameMs = 0;
  private jump = false;
  private readonly sampleT: number[] = [];
  private readonly sampleTarget: number[] = [];
  private readonly sampleYaw: number[] = [];
  private readonly samplePitch: number[] = [];

  constructor(
    private readonly round: number,
    private readonly knots: readonly TrackKnot[],
    private readonly durationMs: number = TASKS.TRACK_ROUND_MS,
  ) {}

  /** The target starts on the horizon, straight ahead of where the user looks now. */
  begin(core: InputCore): void {
    this.centre = { yawDeg: core.aim.yawDeg, pitchDeg: 0 };
    this.targetYawDeg = this.centre.yawDeg;
    this.eventStart = core.log.length;
  }

  /** Seconds left in the round, for the edge of the screen. */
  remainingSeconds(): number {
    return Math.max(0, Math.ceil((this.durationMs - this.elapsedMs) / 1000));
  }

  move(move: MoveInfo): void {
    if (move.jump) this.jump = true;
  }

  button(): void {}

  frame(now: number, deltaMs: number, core: InputCore): void {
    if (this.done) return;
    if (this.startT === null) this.startT = now;
    const elapsed = now - this.startT;
    if (elapsed >= this.durationMs) {
      this.finish(now, core);
      return;
    }
    this.elapsedMs = elapsed;
    this.targetYawDeg = this.centre.yawDeg + trackOffsetDeg(this.knots, elapsed);
    const target: Direction = { yawDeg: this.targetYawDeg, pitchDeg: 0 };
    this.sampleT.push(now);
    this.sampleTarget.push(this.targetYawDeg);
    this.sampleYaw.push(core.aim.yawDeg);
    this.samplePitch.push(core.aim.pitchDeg);

    // What this frame shows stands for the time since the previous frame, once that lies wholly in the scored part.
    if (deltaMs > 0 && elapsed - deltaMs >= TASKS.TRACK_UNSCORED_MS) {
      this.scoredMs += deltaMs;
      this.errorSum += separationDeg(core.aim, target) * deltaMs;
      if (rayHitsTarget(core.aim, target, TASKS.TRACK_DIAMETER_DEG)) this.onTargetMs += deltaMs;
      if (deltaMs > this.maxFrameMs) this.maxFrameMs = deltaMs;
    }
  }

  scene(): SceneModel {
    if (this.done) return { targets: [], arrow: 0 };
    return {
      targets: [{ yawDeg: this.targetYawDeg, pitchDeg: 0, diameterDeg: TASKS.TRACK_DIAMETER_DEG, kind: 'target' }],
      arrow: 0,
    };
  }

  private finish(now: number, core: InputCore): void {
    const startT = this.startT ?? now;
    const flags: TrialFlag[] = [];
    if (this.jump) flags.push('jump');
    this.record = {
      round: this.round,
      diameterDeg: TASKS.TRACK_DIAMETER_DEG,
      centre: this.centre,
      startT,
      endT: now,
      scoredFromT: startT + TASKS.TRACK_UNSCORED_MS,
      knots: this.knots.map((k) => ({ ...k })),
      samples: {
        t: Float64Array.from(this.sampleT),
        targetYawDeg: Float64Array.from(this.sampleTarget),
        aimYawDeg: Float64Array.from(this.sampleYaw),
        aimPitchDeg: Float64Array.from(this.samplePitch),
      },
      scoredMs: this.scoredMs,
      meanErrorDeg: this.scoredMs > 0 ? this.errorSum / this.scoredMs : null,
      onTargetFraction: this.scoredMs > 0 ? this.onTargetMs / this.scoredMs : null,
      maxFrameMs: this.maxFrameMs,
      flags,
      eventStart: this.eventStart,
      eventEnd: core.log.length,
    };
    this.done = true;
  }
}
