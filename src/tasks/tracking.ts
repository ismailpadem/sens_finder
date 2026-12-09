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

/**
 * A path for one round: legs of constant speed in alternating directions. Around each
 * reversal the velocity goes linearly from one leg's value to the next's, through zero:
 * the short slowdown at the turn.
 */
export function planTrackPath(rng: Rng, durationMs: number = TASKS.TRACK_ROUND_MS): TrackKnot[] {
  const [minSpeed, maxSpeed] = TASKS.TRACK_SPEED_DEG_PER_S;
  const [minLeg, maxLeg] = TASKS.TRACK_LEG_MS;
  const half = TASKS.TRACK_TURN_MS / 2;

  // Legs: when each ends and its velocity.
  const legs: Array<{ endMs: number; velocity: number }> = [];
  let direction: 1 | -1 = rng.sign();
  let t = 0;
  let offset = 0;
  while (t < durationMs) {
    let speed = rng.uniform(minSpeed, maxSpeed);
    let leg = rng.uniform(minLeg, maxLeg);
    // Keep the target near where the round began: a leg that would carry it too far is cut
    // short, and slowed down if that is not enough. Neither goes below its own minimum.
    const room = Math.max(0, TASKS.TRACK_MAX_OFFSET_DEG - direction * offset);
    if ((speed * leg) / 1000 > room) {
      leg = Math.max(minLeg, (room / speed) * 1000);
      if ((speed * leg) / 1000 > room) speed = Math.max(minSpeed, (room / leg) * 1000);
    }
    t += leg;
    offset += (direction * speed * leg) / 1000;
    legs.push({ endMs: t, velocity: direction * speed });
    direction = direction === 1 ? -1 : 1;
  }

  // Knots of the piecewise-linear velocity, then the offsets by exact integration.
  const knots: TrackKnot[] = [{ tMs: 0, velocityDegPerS: legs[0]!.velocity, offsetDeg: 0 }];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    const next = legs[i + 1];
    if (next) {
      knots.push({ tMs: leg.endMs - half, velocityDegPerS: leg.velocity, offsetDeg: 0 });
      knots.push({ tMs: leg.endMs + half, velocityDegPerS: next.velocity, offsetDeg: 0 });
    } else {
      knots.push({ tMs: leg.endMs, velocityDegPerS: leg.velocity, offsetDeg: 0 });
    }
  }
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    b.offsetDeg = a.offsetDeg + ((a.velocityDegPerS + b.velocityDegPerS) / 2) * ((b.tMs - a.tMs) / 1000);
  }
  return knots;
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
