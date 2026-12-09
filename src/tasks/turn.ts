/**
 * Wide-turn task (spec section 11, D).
 *
 * One trial: the user clicks the start point; after a random wait an arrow shows the side and
 * the target stands 90°, 135° or 180° that way, on the horizon. The trial runs until the
 * target is hit; a miss does not end it. Measured: time from the start of the movement to the hit.
 *
 * The start point of each trial is put where the user is looking then, so there is no need
 * to turn back between trials.
 */
import { TASKS } from '../config';
import type { InputCore, MoveInfo } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { discardNote } from './flick';
import { rayHitsTarget, separationDeg } from './geometry';
import { axisToTarget, findLaunch, type Launch } from './movement';
import type { Rng } from './rng';
import type { Direction, SceneModel, TargetModel } from './scene';
import { resolveShot, type PendingShot, type ShotRecord, type TaskContext } from './shot';
import type { DiscardReason, TrialFlag, TurnTrialRecord } from './types';

export interface TurnPlan {
  planIndex: number;
  angleDeg: number;
  side: 1 | -1;
  foreperiodMs: number;
}

/** Every angle once to the right and once to the left, in random order. */
export function planTurns(rng: Rng): TurnPlan[] {
  const plans: TurnPlan[] = [];
  for (const angleDeg of TASKS.TURN_ANGLES_DEG) {
    for (const side of [1, -1] as const) {
      plans.push({ planIndex: 0, angleDeg, side, foreperiodMs: rng.uniform(TASKS.FOREPERIOD_MS[0], TASKS.FOREPERIOD_MS[1]) });
    }
  }
  rng.shuffle(plans);
  plans.forEach((plan, i) => {
    plan.planIndex = i;
  });
  return plans;
}

type State = 'idle' | 'seek' | 'wait' | 'go' | 'closing';

interface Queued {
  plan: TurnPlan;
  attempt: number;
}

export class TurnTask {
  readonly records: TurnTrialRecord[] = [];
  done = false;
  note = '';
  repeats = 0;

  private readonly queue: Queued[];
  private readonly planned: number;
  private counted = 0;
  private state: State = 'idle';
  private current: Queued | null = null;
  /** The live view direction, for the arrow. */
  private aim: Direction = { yawDeg: 0, pitchDeg: 0 };
  private home: Direction = { yawDeg: 0, pitchDeg: 0 };
  private armT = 0;
  private armIndex = 0;
  private onsetT = 0;
  private origin: Direction = { yawDeg: 0, pitchDeg: 0 };
  private target: Direction = { yawDeg: 0, pitchDeg: 0 };
  private pending: PendingShot[] = [];
  private shots: ShotRecord[] = [];
  private maxFrameMs = 0;
  private jump = false;
  private feedback: { model: TargetModel; until: number } | null = null;

  constructor(
    plans: readonly TurnPlan[],
    private readonly context: TaskContext,
  ) {
    this.queue = plans.map((plan) => ({ plan, attempt: 0 }));
    this.planned = plans.length;
  }

  begin(core: InputCore): void {
    this.aim = core.aim;
    this.advance();
  }

  progress(): { done: number; total: number } {
    return { done: this.counted, total: this.planned };
  }

  move(move: MoveInfo): void {
    if (this.state === 'go' && move.jump) this.jump = true;
  }

  button(button: ButtonInfo, core: InputCore): void {
    if (button.type !== 'down') return;
    if (this.state === 'seek') {
      if (!rayHitsTarget(core.aim, this.home, TASKS.START_POINT_DIAMETER_DEG)) return;
      this.armT = button.t;
      this.armIndex = button.logIndex;
      this.note = '';
      this.state = 'wait';
      return;
    }
    if (this.state === 'go') {
      this.pending.push({
        t: button.t,
        now: button.now,
        logIndex: button.logIndex,
        aim: { yawDeg: core.aim.yawDeg, pitchDeg: core.aim.pitchDeg },
      });
    }
  }

  frame(now: number, deltaMs: number, core: InputCore): void {
    if (this.feedback && now >= this.feedback.until) this.feedback = null;
    const trial = this.current;

    if (this.state === 'wait' && trial) {
      if (now < this.armT + trial.plan.foreperiodMs) return;
      this.origin = { yawDeg: core.aim.yawDeg, pitchDeg: core.aim.pitchDeg };
      // To the side or behind, on the horizon.
      this.target = { yawDeg: this.origin.yawDeg + trial.plan.side * trial.plan.angleDeg, pitchDeg: 0 };
      this.onsetT = now;
      this.maxFrameMs = 0;
      this.jump = false;
      this.pending = [];
      this.shots = [];
      this.state = 'go';
      return;
    }

    if (this.state === 'go' && trial) {
      if (deltaMs > this.maxFrameMs) this.maxFrameMs = deltaMs;
      // Shots are judged in the order they were made, each on the first frame that began after its click.
      while (this.pending.length > 0 && now >= this.pending[0]!.now) {
        const pending = this.pending.shift()!;
        const shot = resolveShot(core.log, pending, this.origin, this.target, TASKS.TURN_DIAMETER_DEG, this.context);
        this.shots.push(shot);
        if (shot.hit) {
          this.closeWithHit(trial, shot, now, core);
          return;
        }
      }
      if (this.pending.length === 0 && now - this.onsetT >= TASKS.TURN_TIMEOUT_MS) {
        this.close(trial, now, core, null, null, 'timeout');
      }
      return;
    }

    if (this.state === 'closing' && this.feedback === null) this.done = true;
  }

  scene(): SceneModel {
    const targets: TargetModel[] = [];
    if (this.feedback) targets.push(this.feedback.model);
    const start = TASKS.START_POINT_DIAMETER_DEG;
    let arrow: -1 | 0 | 1 = 0;
    if (this.state === 'seek') targets.push({ ...this.home, diameterDeg: start, kind: 'start' });
    else if (this.state === 'wait') targets.push({ ...this.home, diameterDeg: start, kind: 'start-armed' });
    else if (this.state === 'go' && this.current) {
      targets.push({ ...this.target, diameterDeg: TASKS.TURN_DIAMETER_DEG, kind: 'target' });
      // The arrow leads the way until the target is well inside the picture.
      if (separationDeg(this.aim, this.target) > TASKS.TURN_ARROW_HIDE_DEG) arrow = this.current.plan.side;
    }
    return { targets, arrow };
  }

  private closeWithHit(trial: Queued, shot: ShotRecord, now: number, core: InputCore): void {
    const launch = findLaunch(core.log, {
      from: this.armIndex,
      to: core.log.length,
      armT: this.armT,
      onsetT: this.onsetT,
      endT: shot.t,
      ...axisToTarget(this.origin, this.target, this.context.conversion),
    });
    let discarded: DiscardReason | null = null;
    if (launch === null) discarded = 'no-movement';
    else if (launch.t - this.onsetT < TASKS.MIN_REACTION_MS) discarded = 'early-start';
    this.close(trial, now, core, shot, launch, discarded);
  }

  private close(
    trial: Queued,
    now: number,
    core: InputCore,
    hit: ShotRecord | null,
    launch: Launch | null,
    discarded: DiscardReason | null,
  ): void {
    const { plan } = trial;
    const movementStartT = launch === null ? null : launch.t;
    const flags: TrialFlag[] = [];
    if (this.jump) flags.push('jump');
    if (this.shots.some((s) => s.resolution === 'event' && (s.lateEvents > 0 || s.earlyEvents > 0))) flags.push('event-order');
    this.records.push({
      planIndex: plan.planIndex,
      attempt: trial.attempt,
      angleDeg: plan.angleDeg,
      side: plan.side,
      diameterDeg: TASKS.TURN_DIAMETER_DEG,
      foreperiodMs: plan.foreperiodMs,
      origin: this.origin,
      target: this.target,
      armT: this.armT,
      onsetT: this.onsetT,
      movementStartT,
      launch,
      reactionMs: movementStartT === null ? null : movementStartT - this.onsetT,
      shots: this.shots,
      misses: this.shots.filter((s) => !s.hit).length,
      hitT: hit ? hit.t : null,
      turnMs: hit && movementStartT !== null ? hit.t - movementStartT : null,
      discarded,
      maxFrameMs: this.maxFrameMs,
      flags,
      eventStart: this.armIndex,
      eventEnd: core.log.length,
    });

    this.feedback = {
      model: { ...this.target, diameterDeg: TASKS.TURN_DIAMETER_DEG, kind: discarded === null ? 'hit' : 'miss' },
      until: now + TASKS.FEEDBACK_MS,
    };
    if (discarded === null) {
      this.counted++;
      this.note = '';
    } else {
      const repeat = this.repeats < TASKS.MAX_REPEATS;
      if (repeat) {
        this.repeats++;
        this.queue.push({ plan, attempt: trial.attempt + 1 });
      }
      this.note = discardNote(discarded, repeat);
    }
    this.pending = [];
    this.shots = [];
    this.advance();
  }

  private advance(): void {
    this.current = this.queue.shift() ?? null;
    if (this.current) {
      // The next start point stands where the user looks now, on the horizon.
      this.home = { yawDeg: this.aim.yawDeg, pitchDeg: 0 };
      this.state = 'seek';
    } else {
      this.state = 'closing';
    }
  }
}
