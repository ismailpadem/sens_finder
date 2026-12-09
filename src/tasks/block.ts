/**
 * One block (spec section 11): warm-up, flick, tracking and wide turn at a single sensitivity,
 * run as one step on the stage. Between the tasks an instruction card waits for a click.
 *
 * While a trial runs nothing is written in the middle of the screen: the card is gone and only
 * a small progress line stays at the edge (spec section 8).
 *
 * The step sees processed mouse events and frame times only, so it runs unchanged against
 * synthetic input in the unit tests. On-screen text is Turkish (spec rule 7).
 */
import type { HudModel, Step } from '../calibration/steps';
import { FRAMES, TASKS } from '../config';
import { frameStats } from '../core/frames';
import type { AimConversion } from '../core/input';
import { TimestampCheck, type TimestampVerdict } from '../core/timestamps';
import type { EventLog, InputCore, MoveInfo } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { arrangeFlick, FlickTask, planFlick, planFlickSet, planWarmup, type FlickItem } from './flick';
import { MOVEMENT_START_RULE } from './movement';
import { streamFor } from './rng';
import { EMPTY_SCENE, type SceneModel } from './scene';
import type { ShotResolution, TaskContext } from './shot';
import { arrangeTrackPath, planTrackLegs, planTrackPath, TrackRound, type TrackLeg } from './tracking';
import { planTurns, TurnTask } from './turn';
import type { BlockPhase, BlockResult, BlockStatus, StoredEvents, TrackRoundRecord, TrialFlag } from './types';

/**
 * What the blocks of one session have in common, so that they are equally hard (spec section 13):
 * the flick targets and, per tracking round, the legs of the scored part. Each block puts them
 * in its own order and mirrors them.
 */
export interface SessionTasks {
  flick: FlickItem[];
  track: TrackLeg[][];
}

export function planSessionTasks(seed: number): SessionTasks {
  return {
    flick: planFlickSet(streamFor(seed, 'session-flick')),
    track: Array.from({ length: TASKS.TRACK_ROUNDS }, (_, round) => planTrackLegs(streamFor(seed, `session-track-${round}`))),
  };
}

export interface BlockOptions {
  /** Fixes every random choice of the block. */
  seed: number;
  /** The session's tasks; a block that stands alone draws its own from the seed. */
  tasks?: SessionTasks;
  conversion: AimConversion;
  /** How shots are resolved; follows the click-while-moving test of the calibration. */
  resolution: ShotResolution;
  /** True for the first block of a session: the timestamp check runs during the warm-up (spec section 7). */
  checkTimestamps: boolean;
}

interface Card {
  title: string;
  progress: string;
  lines: string[];
}

type Stage =
  | { kind: 'card'; card: Card; phase: BlockPhase }
  | { kind: 'warmup' }
  | { kind: 'flick' }
  | { kind: 'track'; round: number }
  | { kind: 'turn' };

const START_HINT = 'Başlamak için sol tıkla · Esc: bloğu bırak';
const EXIT_HINT = 'Esc: bloğu bırak';

const seconds = (ms: number): string => String(ms / 1000);

function cards(): Record<'warmup' | 'flick' | 'track' | 'turn', Card> {
  const flickTrials = TASKS.FLICK_CONDITIONS.length * TASKS.FLICK_TRIALS_PER_CONDITION;
  const turnTrials = TASKS.TURN_ANGLES_DEG.length * 2;
  return {
    warmup: {
      title: 'A. Isınma',
      progress: `${TASKS.WARMUP_TRIALS} hedef, puansız`,
      lines: [
        'Mavi noktaya nişan al ve tıkla. Kısa bir beklemeden sonra hedef belirir.',
        'Hedefe git ve tek atış yap. İsabet de ıska da denemeyi bitirir.',
        'Mouse’u kendi tutuşunla, serbestçe kullan.',
      ],
    },
    flick: {
      title: 'B. Flick',
      progress: `${flickTrials} deneme, puanlı`,
      lines: [
        'Olabildiğince hızlı ol ama ıskalama.',
        'Akış ısınmadaki gibi: mavi noktaya tıkla, hedef belirince git ve tek atış yap.',
        'Hedef belirmeden harekete geçersen deneme sayılmaz, sona eklenir.',
      ],
    },
    track: {
      title: 'C. Takip',
      progress: `${TASKS.TRACK_ROUNDS} tur × ${seconds(TASKS.TRACK_ROUND_MS)} saniye`,
      lines: [
        'Nişangâhı hareket eden hedefin üstünde tut. Tıklamak gerekmez.',
        'Hedef sağa sola gider ve aniden yön değiştirir.',
        `Her turun ilk ${seconds(TASKS.TRACK_UNSCORED_MS)} saniyesi puansızdır. Puan, hedef yön değiştirdikten sonraki kararlı izlemeden hesaplanır.`,
      ],
    },
    turn: {
      title: 'D. Geniş dönüş',
      progress: `${turnTrials} deneme, puanlı`,
      lines: [
        'Her denemeden önce mouse’u mousepad’in ortasına al.',
        `Mavi noktaya tıkla. Ok hangi yönü gösterirse o yöne dön: hedef ${TASKS.TURN_ANGLES_DEG.join('°, ')}° uzakta belirir.`,
        'Deneme hedefi vurana kadar sürer; ıska denemeyi bitirmez.',
      ],
    },
  };
}

function buildStages(): Stage[] {
  const c = cards();
  const stages: Stage[] = [
    { kind: 'card', card: c.warmup, phase: 'warmup' },
    { kind: 'warmup' },
    { kind: 'card', card: c.flick, phase: 'flick' },
    { kind: 'flick' },
  ];
  for (let round = 0; round < TASKS.TRACK_ROUNDS; round++) {
    const card: Card =
      round === 0
        ? c.track
        : {
            title: 'C. Takip',
            progress: `Tur ${round + 1} / ${TASKS.TRACK_ROUNDS}`,
            lines: ['Sıradaki tur hazır. Gerekirse mouse’u mousepad’in ortasına al.'],
          };
    stages.push({ kind: 'card', card, phase: 'tracking' }, { kind: 'track', round });
  }
  stages.push({ kind: 'card', card: c.turn, phase: 'turn' }, { kind: 'turn' });
  return stages;
}

/** Copies the recorder's log. Counts go into 16-bit integers when all of them fit, which they do with raw input. */
export function packEvents(log: EventLog): StoredEvents {
  const n = log.length;
  let fits = true;
  for (let i = 0; i < n && fits; i++) {
    const dx = log.dx[i]!;
    const dy = log.dy[i]!;
    fits = Number.isInteger(dx) && Number.isInteger(dy) && Math.abs(dx) <= 32767 && Math.abs(dy) <= 32767;
  }
  return {
    t: log.t.slice(0, n),
    dx: fits ? Int16Array.from(log.dx.subarray(0, n)) : log.dx.slice(0, n),
    dy: fits ? Int16Array.from(log.dy.subarray(0, n)) : log.dy.slice(0, n),
  };
}

export class BlockStep implements Step<BlockResult> {
  readonly id = 'block';
  readonly showMarker = false;
  complete = false;
  /** Changes whenever the text on the stage must change at once, not at the next refresh. */
  hudEpoch = 0;

  private readonly context: TaskContext;
  private readonly stages = buildStages();
  private stageIndex = 0;
  private status: BlockStatus = 'completed';
  private cardSince: number | null = null;
  private skipDelta = true;
  private startedT: number | null = null;
  private lastFrameT = 0;

  private warmup: FlickTask | null = null;
  private flick: FlickTask | null = null;
  private track: TrackRound | null = null;
  private turn: TurnTask | null = null;
  private readonly rounds: TrackRoundRecord[] = [];

  private readonly check = new TimestampCheck();
  private timestampVerdict: TimestampVerdict | null = null;
  private warmupExtensions = 0;
  private readonly warmupDeltas: number[] = [];
  private readonly frameDeltas: number[] = [];

  constructor(private readonly options: BlockOptions) {
    this.context = { conversion: options.conversion, resolution: options.resolution };
  }

  begin(): void {}

  move(move: MoveInfo, core: InputCore): void {
    const stage = this.stages[this.stageIndex];
    if (!stage || this.complete) return;
    switch (stage.kind) {
      case 'warmup':
        if (this.options.checkTimestamps) this.check.addMove(move.t, move.now, core.lastSubTimestamps());
        this.warmup?.move(move);
        break;
      case 'flick':
        this.flick?.move(move);
        break;
      case 'track':
        this.track?.move(move);
        break;
      case 'turn':
        this.turn?.move(move);
        break;
      default:
        break;
    }
  }

  button(button: ButtonInfo, core: InputCore): void {
    const stage = this.stages[this.stageIndex];
    if (!stage || this.complete) return;
    switch (stage.kind) {
      case 'card':
        // The click that ended the previous task must not start the next one by accident.
        if (button.type === 'down' && this.cardSince !== null && button.now - this.cardSince >= TASKS.INTRO_MIN_MS) {
          this.enter(this.stageIndex + 1, core);
        }
        break;
      case 'warmup':
        this.warmup?.button(button, core);
        break;
      case 'flick':
        this.flick?.button(button, core);
        break;
      case 'turn':
        this.turn?.button(button, core);
        break;
      default:
        break;
    }
  }

  frame(now: number, deltaMs: number, core: InputCore): void {
    if (this.complete) return;
    if (this.startedT === null) this.startedT = now;
    this.lastFrameT = now;
    const stage = this.stages[this.stageIndex];
    if (!stage) return;
    if (stage.kind === 'card') {
      if (this.cardSince === null) this.cardSince = now;
      return;
    }

    // The first frame of a task spans the end of the card before it; it is not part of the task's pacing.
    if (this.skipDelta) this.skipDelta = false;
    else if (deltaMs > 0) {
      this.frameDeltas.push(deltaMs);
      if (stage.kind === 'warmup') this.warmupDeltas.push(deltaMs);
    }

    switch (stage.kind) {
      case 'warmup':
        this.warmup?.frame(now, deltaMs, core);
        if (this.warmup?.done) this.warmupDone(core);
        break;
      case 'flick':
        this.flick?.frame(now, deltaMs, core);
        if (this.flick?.done) this.enter(this.stageIndex + 1, core);
        break;
      case 'track':
        this.track?.frame(now, deltaMs, core);
        if (this.track?.done) {
          if (this.track.record) this.rounds.push(this.track.record);
          this.track = null;
          this.enter(this.stageIndex + 1, core);
        }
        break;
      case 'turn':
        this.turn?.frame(now, deltaMs, core);
        if (this.turn?.done) this.enter(this.stageIndex + 1, core);
        break;
    }
  }

  scene(): SceneModel {
    const stage = this.stages[this.stageIndex];
    if (!stage || this.complete) return EMPTY_SCENE;
    switch (stage.kind) {
      case 'warmup':
        return this.warmup?.scene() ?? EMPTY_SCENE;
      case 'flick':
        return this.flick?.scene() ?? EMPTY_SCENE;
      case 'track':
        return this.track?.scene() ?? EMPTY_SCENE;
      case 'turn':
        return this.turn?.scene() ?? EMPTY_SCENE;
      default:
        return EMPTY_SCENE;
    }
  }

  hud(): HudModel {
    const stage = this.stages[this.stageIndex];
    if (!stage) return { layout: 'edge', title: '', progress: '', lines: [], hint: EXIT_HINT };
    const count = (p: { done: number; total: number }): string => `${Math.min(p.done + 1, p.total)} / ${p.total}`;
    switch (stage.kind) {
      case 'card':
        return { layout: 'center', title: stage.card.title, progress: stage.card.progress, lines: stage.card.lines, hint: START_HINT };
      case 'warmup':
        return this.edge('A · Isınma', this.warmup ? count(this.warmup.progress()) : '', this.warmup?.note);
      case 'flick':
        return this.edge('B · Flick', this.flick ? count(this.flick.progress()) : '', this.flick?.note);
      case 'track':
        return this.edge(`C · Takip ${stage.round + 1} / ${TASKS.TRACK_ROUNDS}`, this.track ? `${this.track.remainingSeconds()} s` : '');
      case 'turn':
        return this.edge('D · Geniş dönüş', this.turn ? count(this.turn.progress()) : '', this.turn?.note);
    }
  }

  result(core: InputCore): BlockResult | null {
    return this.build(core, this.status);
  }

  /** The lock or fullscreen was lost: what has been recorded so far, marked as aborted. */
  aborted(core: InputCore): BlockResult | null {
    // Nothing worth keeping before the first trial.
    if (this.warmup === null || this.warmup.records.length === 0) return null;
    return this.build(core, 'aborted');
  }

  private edge(title: string, progress: string, note = ''): HudModel {
    return { layout: 'edge', title, progress, lines: note ? [note] : [], hint: EXIT_HINT };
  }

  private phase(): BlockPhase {
    const stage = this.stages[this.stageIndex];
    if (!stage) return 'done';
    switch (stage.kind) {
      case 'card':
        return stage.phase;
      case 'warmup':
        return 'warmup';
      case 'flick':
        return 'flick';
      case 'track':
        return 'tracking';
      case 'turn':
        return 'turn';
    }
  }

  /** Leave the current stage and start the given one. */
  private enter(index: number, core: InputCore): void {
    this.stageIndex = index;
    this.hudEpoch++;
    this.cardSince = null;
    this.skipDelta = true;
    const stage = this.stages[index];
    if (!stage) {
      this.complete = true;
      return;
    }
    const { seed, tasks } = this.options;
    switch (stage.kind) {
      case 'warmup':
        this.warmup = new FlickTask(planWarmup(streamFor(seed, 'warmup'), TASKS.WARMUP_TRIALS), this.context);
        this.warmup.begin(core);
        break;
      case 'flick':
        this.flick = new FlickTask(
          tasks ? arrangeFlick(tasks.flick, streamFor(seed, 'flick')) : planFlick(streamFor(seed, 'flick')),
          this.context,
        );
        this.flick.begin(core);
        break;
      case 'track':
        this.track = new TrackRound(
          stage.round,
          tasks?.track[stage.round]
            ? arrangeTrackPath(tasks.track[stage.round]!, streamFor(seed, `track-${stage.round}`))
            : planTrackPath(streamFor(seed, `track-${stage.round}`)),
        );
        this.track.begin(core);
        break;
      case 'turn':
        this.turn = new TurnTask(planTurns(streamFor(seed, 'turn')), this.context);
        this.turn.begin(core);
        break;
      default:
        break;
    }
  }

  /** The warm-up is over: this is where the timestamp check gives its verdict (spec section 7). */
  private warmupDone(core: InputCore): void {
    const warmup = this.warmup;
    if (!warmup) return;
    if (this.options.checkTimestamps) {
      const verdict = this.check.evaluate(frameStats(this.warmupDeltas)?.medianMs ?? 0);
      this.timestampVerdict = verdict;
      if (!verdict.sufficient && this.warmupExtensions < TASKS.WARMUP_MAX_EXTENSIONS) {
        // Not enough movement to judge: the warm-up goes on.
        this.warmupExtensions++;
        const first = TASKS.WARMUP_TRIALS + (this.warmupExtensions - 1) * TASKS.WARMUP_EXTENSION_TRIALS;
        const rng = streamFor(this.options.seed, `warmup-extension-${this.warmupExtensions}`);
        warmup.extend(planWarmup(rng, TASKS.WARMUP_EXTENSION_TRIALS, first));
        this.hudEpoch++;
        return;
      }
      if (!verdict.pass) {
        // No scored trial starts without distinct, fresh timestamps (spec rule 3).
        this.status = 'timestamp-failed';
        this.hudEpoch++;
        this.complete = true;
        return;
      }
    }
    this.enter(this.stageIndex + 1, core);
  }

  private build(core: InputCore, status: BlockStatus): BlockResult {
    const frames = frameStats(this.frameDeltas);
    const warmup = this.warmup?.records ?? [];
    const flick = this.flick?.records ?? [];
    const turns = this.turn?.records ?? [];
    if (frames) {
      const limit = frames.medianMs * FRAMES.LATE_FACTOR;
      const mark = (trial: { maxFrameMs: number; flags: TrialFlag[] }): void => {
        if (trial.maxFrameMs > limit && !trial.flags.includes('late-frame')) trial.flags.push('late-frame');
      };
      warmup.forEach(mark);
      flick.forEach(mark);
      this.rounds.forEach(mark);
      turns.forEach(mark);
    }
    return {
      status,
      phase: this.phase(),
      seed: this.options.seed,
      sensitivity: this.options.conversion.sensitivity,
      mYaw: this.options.conversion.mYaw,
      shotResolution: this.options.resolution,
      movementStartRule: MOVEMENT_START_RULE,
      startedT: this.startedT ?? this.lastFrameT,
      endedT: this.lastFrameT,
      timestampCheck: this.timestampVerdict,
      warmupExtensions: this.warmupExtensions,
      frames,
      input: { ...core.counters },
      warmup,
      flick,
      tracking: this.rounds.slice(),
      turns,
      events: packEvents(core.log),
    };
  }
}
