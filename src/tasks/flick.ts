/**
 * Flick task (spec section 11, A and B). The warm-up is the same task, unscored.
 *
 * One trial: a start point stands on the horizon; the user puts the crosshair on it and
 * clicks. After a random wait the start point goes and the target appears, at the planned
 * distance from where the crosshair is at that moment. One shot ends the trial, hit or miss.
 *
 * The start point stays at one place for the whole task, so every trial begins with the
 * mouse on the same part of the mousepad.
 */
import { TASKS } from '../config';
import type { InputCore, MoveInfo } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { offsetDirection, rayHitsTarget } from './geometry';
import { axisToTarget, findLaunch, type Launch } from './movement';
import type { Rng } from './rng';
import type { Direction, SceneModel, TargetModel } from './scene';
import { resolveShot, type PendingShot, type ShotRecord, type TaskContext } from './shot';
import type { DiscardReason, FlickTrialRecord, TrialFlag } from './types';

export interface FlickPlan {
  planIndex: number;
  conditionId: string;
  side: 1 | -1;
  distanceDeg: number;
  slopeDeg: number;
  diameterDeg: number;
  foreperiodMs: number;
}

type Condition = (typeof TASKS.FLICK_CONDITIONS)[number];

function drawTrial(rng: Rng, condition: Condition, side: 1 | -1): FlickPlan {
  return {
    planIndex: 0,
    conditionId: condition.id,
    side,
    distanceDeg: rng.uniform(condition.minDeg, condition.maxDeg),
    slopeDeg: rng.uniform(-TASKS.FLICK_MAX_SLOPE_DEG, TASKS.FLICK_MAX_SLOPE_DEG),
    diameterDeg: condition.diameterDeg,
    foreperiodMs: rng.uniform(TASKS.FOREPERIOD_MS[0], TASKS.FOREPERIOD_MS[1]),
  };
}

function numbered(plans: FlickPlan[], firstIndex: number): FlickPlan[] {
  plans.forEach((plan, i) => {
    plan.planIndex = firstIndex + i;
  });
  return plans;
}

/** What makes a flick trial hard or easy: how far the target is, at what slope, and how big. */
export interface FlickItem {
  conditionId: string;
  distanceDeg: number;
  slopeDeg: number;
  diameterDeg: number;
}

/**
 * The targets of the scored trials: every condition equally often. The blocks of a session use
 * the same targets, in another order and mirrored (spec section 13).
 */
export function planFlickSet(rng: Rng): FlickItem[] {
  const items: FlickItem[] = [];
  for (const condition of TASKS.FLICK_CONDITIONS) {
    for (let i = 0; i < TASKS.FLICK_TRIALS_PER_CONDITION; i++) {
      const { conditionId, distanceDeg, slopeDeg, diameterDeg } = drawTrial(rng, condition, 1);
      items.push({ conditionId, distanceDeg, slopeDeg, diameterDeg });
    }
  }
  return items;
}

/**
 * The scored trials of one block from a set of targets: in random order, and in every
 * condition half of them to the right and half to the left, which ones being drawn anew.
 */
export function arrangeFlick(set: readonly FlickItem[], rng: Rng): FlickPlan[] {
  const plans: FlickPlan[] = [];
  for (const conditionId of new Set(set.map((item) => item.conditionId))) {
    const items = set.filter((item) => item.conditionId === conditionId);
    const sides = rng.shuffle(items.map((_, i): 1 | -1 => (i % 2 === 0 ? 1 : -1)));
    items.forEach((item, i) => {
      plans.push({ planIndex: 0, ...item, side: sides[i]!, foreperiodMs: rng.uniform(TASKS.FOREPERIOD_MS[0], TASKS.FOREPERIOD_MS[1]) });
    });
  }
  return numbered(rng.shuffle(plans), 0);
}

/** The scored trials of a block that stands alone: its own targets, arranged. */
export function planFlick(rng: Rng): FlickPlan[] {
  return arrangeFlick(planFlickSet(rng), rng);
}

/** Warm-up trials: every condition on both sides before any repeats, in random order. */
export function planWarmup(rng: Rng, count: number, firstIndex = 0): FlickPlan[] {
  const plans: FlickPlan[] = [];
  while (plans.length < count) {
    const round: FlickPlan[] = [];
    for (const condition of TASKS.FLICK_CONDITIONS) {
      round.push(drawTrial(rng, condition, 1), drawTrial(rng, condition, -1));
    }
    plans.push(...rng.shuffle(round));
  }
  plans.length = count;
  return numbered(plans, firstIndex);
}

/** Text for the edge of the screen after a trial that does not count. */
export function discardNote(reason: DiscardReason, repeated: boolean): string {
  const what: Record<DiscardReason, string> = {
    'early-start': 'Erken hareket',
    'no-movement': 'Hedefe doğru hareket algılanmadı',
    timeout: 'Süre doldu',
  };
  return `${what[reason]}: ${repeated ? 'deneme sona eklendi.' : 'deneme sayılmadı.'}`;
}

type State = 'idle' | 'seek' | 'wait' | 'go' | 'closing';

interface Queued {
  plan: FlickPlan;
  attempt: number;
}

export class FlickTask {
  /** Every trial in the order it was run, discarded ones included. */
  readonly records: FlickTrialRecord[] = [];
  done = false;
  /** About the trial that just ended; empty when there is nothing to say. */
  note = '';
  /** Discarded trials that were put back at the end of the queue. */
  repeats = 0;

  private readonly queue: Queued[];
  private planned: number;
  private counted = 0;
  private state: State = 'idle';
  private current: Queued | null = null;
  private home: Direction = { yawDeg: 0, pitchDeg: 0 };
  private armT = 0;
  private armIndex = 0;
  private onsetT = 0;
  private origin: Direction = { yawDeg: 0, pitchDeg: 0 };
  private target: Direction = { yawDeg: 0, pitchDeg: 0 };
  private pending: PendingShot | null = null;
  private maxFrameMs = 0;
  private jump = false;
  private feedback: { model: TargetModel; until: number } | null = null;

  constructor(
    plans: readonly FlickPlan[],
    private readonly context: TaskContext,
  ) {
    this.queue = plans.map((plan) => ({ plan, attempt: 0 }));
    this.planned = plans.length;
  }

  /** The start point is put on the horizon, straight ahead of where the user looks now. */
  begin(core: InputCore): void {
    this.home = { yawDeg: core.aim.yawDeg, pitchDeg: 0 };
    this.advance();
  }

  /** Add trials to a task that is running or has just finished (a longer warm-up). */
  extend(plans: readonly FlickPlan[]): void {
    for (const plan of plans) this.queue.push({ plan, attempt: 0 });
    this.planned += plans.length;
    if (this.state === 'closing' || this.done) {
      this.done = false;
      this.advance();
    }
  }

  /** Trials that count so far, out of the planned number. */
  progress(): { done: number; total: number } {
    return { done: this.counted, total: this.planned };
  }

  move(move: MoveInfo): void {
    if (this.state === 'go' && move.jump) this.jump = true;
  }

  button(button: ButtonInfo, core: InputCore): void {
    if (button.type !== 'down') return;
    if (this.state === 'seek') {
      // Only a click on the start point arms the trial.
      if (!rayHitsTarget(core.aim, this.home, TASKS.START_POINT_DIAMETER_DEG)) return;
      this.armT = button.t;
      this.armIndex = button.logIndex;
      this.note = '';
      this.state = 'wait';
      return;
    }
    // A click before the target is there does nothing; after it, the first click is the shot.
    if (this.state === 'go' && this.pending === null) {
      this.pending = {
        t: button.t,
        now: button.now,
        logIndex: button.logIndex,
        aim: { yawDeg: core.aim.yawDeg, pitchDeg: core.aim.pitchDeg },
      };
    }
  }

  frame(now: number, deltaMs: number, core: InputCore): void {
    if (this.feedback && now >= this.feedback.until) this.feedback = null;
    const trial = this.current;

    if (this.state === 'wait' && trial) {
      if (now < this.armT + trial.plan.foreperiodMs) return;
      // The target appears on this frame, measured from where the crosshair is right now.
      this.origin = { yawDeg: core.aim.yawDeg, pitchDeg: core.aim.pitchDeg };
      this.target = offsetDirection(this.origin, trial.plan.distanceDeg, trial.plan.slopeDeg, trial.plan.side);
      this.onsetT = now;
      this.maxFrameMs = 0;
      this.jump = false;
      this.pending = null;
      this.state = 'go';
      return;
    }

    if (this.state === 'go' && trial) {
      if (deltaMs > this.maxFrameMs) this.maxFrameMs = deltaMs;
      const shot = this.pending;
      if (shot) {
        // Wait for a frame that began after the click was handled: one whole round of input delivery has passed.
        if (now >= shot.now) this.resolve(trial, shot, now, core);
      } else if (now - this.onsetT >= TASKS.FLICK_TIMEOUT_MS) {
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
    if (this.state === 'seek') targets.push({ ...this.home, diameterDeg: start, kind: 'start' });
    else if (this.state === 'wait') targets.push({ ...this.home, diameterDeg: start, kind: 'start-armed' });
    else if (this.state === 'go' && this.current) {
      targets.push({ ...this.target, diameterDeg: this.current.plan.diameterDeg, kind: 'target' });
    }
    return { targets, arrow: 0 };
  }

  private resolve(trial: Queued, pending: PendingShot, now: number, core: InputCore): void {
    const shot = resolveShot(core.log, pending, this.origin, this.target, trial.plan.diameterDeg, this.context);
    const launch = findLaunch(core.log, {
      from: this.armIndex,
      to: core.log.length,
      armT: this.armT,
      onsetT: this.onsetT,
      endT: shot.t,
      ...axisToTarget(this.origin, this.target, this.context.conversion),
    });
    // Tremor while the target appears is no reason to discard; a launch sooner than a reaction can be is.
    let discarded: DiscardReason | null = null;
    if (launch === null) discarded = 'no-movement';
    else if (launch.t - this.onsetT < TASKS.MIN_REACTION_MS) discarded = 'early-start';
    this.close(trial, now, core, shot, launch, discarded);
  }

  private close(
    trial: Queued,
    now: number,
    core: InputCore,
    shot: ShotRecord | null,
    launch: Launch | null,
    discarded: DiscardReason | null,
  ): void {
    const { plan } = trial;
    const movementStartT = launch === null ? null : launch.t;
    const flags: TrialFlag[] = [];
    if (this.jump) flags.push('jump');
    if (shot && shot.resolution === 'event' && (shot.lateEvents > 0 || shot.earlyEvents > 0)) flags.push('event-order');
    this.records.push({
      planIndex: plan.planIndex,
      attempt: trial.attempt,
      conditionId: plan.conditionId,
      side: plan.side,
      distanceDeg: plan.distanceDeg,
      slopeDeg: plan.slopeDeg,
      diameterDeg: plan.diameterDeg,
      foreperiodMs: plan.foreperiodMs,
      origin: this.origin,
      target: this.target,
      armT: this.armT,
      onsetT: this.onsetT,
      movementStartT,
      launch,
      reactionMs: movementStartT === null ? null : movementStartT - this.onsetT,
      movementMs: movementStartT === null || shot === null ? null : shot.t - movementStartT,
      shot,
      discarded,
      maxFrameMs: this.maxFrameMs,
      flags,
      eventStart: this.armIndex,
      eventEnd: core.log.length,
    });

    const hit = discarded === null && shot !== null && shot.hit;
    this.feedback = {
      model: { ...this.target, diameterDeg: plan.diameterDeg, kind: hit ? 'hit' : 'miss' },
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
    this.pending = null;
    this.advance();
  }

  private advance(): void {
    this.current = this.queue.shift() ?? null;
    this.state = this.current ? 'seek' : 'closing';
  }
}
