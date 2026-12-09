/**
 * The measurements of the calibration screen (spec section 9) and the free-look mode.
 * Steps only see processed mouse events and frame times, so they run unchanged against
 * synthetic input in the unit tests. On-screen text is Turkish (spec rule 7).
 */
import { CALIBRATION, FRAMES } from '../config';
import { netCounts, turnResidualDeg, type Stroke } from '../core/calibration';
import { spreadFraction } from '../core/stats';
import { analyzeClick, summarizeClickOrder, type ClickAnalysis, type ClickOrderSummary, type ClickRecord } from '../core/clickOrder';
import { frameStats } from '../core/frames';
import { estimateGridMs, median, roundTo } from '../core/stats';
import { TimestampCheck } from '../core/timestamps';
import type { EventLog, InputCore, MoveInfo } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import type { SceneModel } from '../tasks/scene';
import type { MotionResult } from './types';

/** Text shown on the stage while a step runs. */
export interface HudModel {
  /**
   * Where the text goes. 'panel' (default): a box in the corner, for the calibration steps.
   * 'center': an instruction card in the middle, only between trials. 'edge': one small line
   * at the edge, the only text allowed while a scored trial runs (spec section 8).
   */
  layout?: 'panel' | 'center' | 'edge';
  title: string;
  progress: string;
  lines: string[];
  hint: string;
}

export interface Step<R> {
  readonly id: string;
  /** Whether the orange marker at yaw 0 is shown. */
  readonly showMarker: boolean;
  /** Called once, when lock and fullscreen are held and input starts to flow. */
  begin(core: InputCore): void;
  move(move: MoveInfo, core: InputCore): void;
  button(button: ButtonInfo, core: InputCore): void;
  /** @param now frame time, @param deltaMs time since the previous frame (0 for the first) */
  frame(now: number, deltaMs: number, core: InputCore): void;
  readonly complete: boolean;
  hud(core: InputCore): HudModel;
  /** The result from what has been collected; null when that is not enough. */
  result(core: InputCore): R | null;
  /** Targets and the arrow to draw this frame; asked after every frame() call. Steps without targets leave it out. */
  scene?(): SceneModel;
  /** When this number changes, the text on the stage is redrawn at once instead of at the next refresh. */
  readonly hudEpoch?: number;
  /** What is worth keeping when the lock or fullscreen is lost mid-step; null or absent when nothing is. */
  aborted?(core: InputCore): R | null;
}

const EXIT_HINT = 'Esc: çık';
const fmt = (value: number, decimals: number): string => value.toFixed(decimals);

/* ------------------------------------------------------------------ motion */

export interface ReportTiming {
  reportRateHz: number | null;
  medianIntervalMs: number | null;
}

/** Report rate while the mouse was moving, from the timestamps of the recorded sub-events. */
export function reportTiming(log: EventLog): ReportTiming {
  const intervals: number[] = [];
  let activeMs = 0;
  let activeReports = 0;
  for (let i = 1; i < log.length; i++) {
    const d = log.t[i]! - log.t[i - 1]!;
    if (d < 0 || d >= CALIBRATION.MOTION_IDLE_GAP_MS) continue;
    activeReports++;
    activeMs += d;
    if (d > 0) intervals.push(d);
  }
  const med = median(intervals);
  return {
    reportRateHz: activeMs > 0 ? roundTo((activeReports / activeMs) * 1000, 1) : null,
    medianIntervalMs: med === null ? null : roundTo(med, 4),
  };
}

export interface MotionEnvironment {
  rawLock: boolean;
  crossOriginIsolated: boolean;
  clockStepMs: number | null;
  /** Wall clock for the record; injectable for tests. */
  isoNow: () => string;
}

/** Step 1: move the mouse for a fixed time; checks timestamps, report rate and frame pacing. */
export class MotionStep implements Step<MotionResult> {
  readonly id = 'motion';
  readonly showMarker = false;
  complete = false;

  private readonly check = new TimestampCheck();
  private readonly frameDeltas: number[] = [];
  private startedAt: number | null = null;
  private endedAt: number | null = null;

  constructor(private readonly env: MotionEnvironment) {}

  begin(): void {}

  move(move: MoveInfo, core: InputCore): void {
    if (this.complete) return;
    if (this.startedAt === null) {
      if (move.dx === 0 && move.dy === 0) return;
      this.startedAt = move.now;
    }
    this.check.addMove(move.t, move.now, core.lastSubTimestamps());
  }

  button(): void {}

  frame(now: number, deltaMs: number): void {
    if (this.complete || this.startedAt === null) return;
    // Only frames that lie wholly inside the measurement count.
    if (deltaMs > 0 && now - deltaMs >= this.startedAt) this.frameDeltas.push(deltaMs);
    if (now - this.startedAt >= CALIBRATION.MOTION_TEST_MS) {
      this.endedAt = now;
      this.complete = true;
    }
  }

  hud(): HudModel {
    const total = CALIBRATION.MOTION_TEST_MS / 1000;
    if (this.startedAt === null) {
      return {
        title: 'Ham girdi ve zaman damgası kontrolü',
        progress: `${total} saniye`,
        lines: ['Mouse’u hızlı daireler çizerek hareket ettir.', 'Süre ilk hareketle başlar; bitene kadar durma.'],
        hint: EXIT_HINT,
      };
    }
    const elapsed = Math.min(total, ((this.endedAt ?? performance.now()) - this.startedAt) / 1000);
    return {
      title: 'Ham girdi ve zaman damgası kontrolü',
      progress: `${fmt(elapsed, 1)} / ${total} s`,
      lines: ['Durma: hızlı daireler çizmeye devam et.'],
      hint: EXIT_HINT,
    };
  }

  result(core: InputCore): MotionResult | null {
    if (this.startedAt === null) return null;
    const end = this.endedAt ?? this.startedAt;
    const durationMs = end - this.startedAt;
    const frames = frameStats(this.frameDeltas);
    const timing = reportTiming(core.log);
    const c = core.counters;
    const timestamps: number[] = [];
    for (let i = 0; i < core.log.length; i++) timestamps.push(core.log.t[i]!);
    return {
      measuredAt: this.env.isoNow(),
      durationMs: roundTo(durationMs, 1),
      rawLock: this.env.rawLock,
      mainEvents: c.mainEvents,
      subEvents: c.subEvents,
      mainEventsPerSec: durationMs > 0 ? roundTo((c.mainEvents / durationMs) * 1000, 1) : 0,
      reportRateHz: timing.reportRateHz,
      medianSubIntervalMs: timing.medianIntervalMs,
      subSumMismatches: c.mismatches,
      eventsWithoutSubs: c.withoutSubs,
      jumps: c.jumps,
      nonIntegerEvents: c.nonInteger,
      timestampGridMs: estimateGridMs(timestamps),
      clockStepMs: this.env.clockStepMs,
      crossOriginIsolated: this.env.crossOriginIsolated,
      // Without a frame measurement there is nothing to compare the lag with; the verdict is then "insufficient".
      timestamps: this.check.evaluate(frames?.medianMs ?? 0),
      frames,
    };
  }
}

/* ----------------------------------------------------------------- strokes */

export interface StrokePhase {
  /** Shown on the stage, e.g. "Yavaş". Empty for a single-phase step. */
  label: string;
  count: number;
  instruction: string;
  /** When given, the stage shows how much the strokes of this phase differ, against this limit. */
  spreadLimit?: number;
}

export interface StrokeStepResult {
  /** Strokes of each phase, in order. */
  phases: Stroke[][];
  /** Button presses with too little movement to be a stroke. */
  ignored: number;
  /** Events above the jump limit seen during strokes. */
  jumps: number;
}

/**
 * Steps 2 and 4: slide the mouse from one stop to the other with the left button held.
 * Each hold is one stroke: the net counts and the time from the first to the last movement.
 */
export class StrokeStep implements Step<StrokeStepResult> {
  readonly showMarker = false;
  complete = false;

  private readonly strokes: Stroke[][];
  private phaseIndex = 0;
  private held = false;
  private sumDx = 0;
  private sumDy = 0;
  private firstT: number | null = null;
  private lastT = 0;
  private ignored = 0;
  private jumps = 0;
  private lastLine = '';

  /**
   * @param describe one line about a finished stroke, shown on the stage
   */
  constructor(
    readonly id: string,
    private readonly title: string,
    private readonly phases: readonly StrokePhase[],
    private readonly describe: (stroke: Stroke) => string,
  ) {
    this.strokes = phases.map(() => []);
  }

  begin(): void {}

  move(move: MoveInfo, core: InputCore): void {
    if (!this.held || this.complete) return;
    if (move.dx === 0 && move.dy === 0) return;
    this.sumDx += move.dx;
    this.sumDy += move.dy;
    if (move.jump) this.jumps++;
    if (this.firstT === null) this.firstT = core.log.t[move.logStart]!;
    this.lastT = core.log.t[move.logEnd - 1]!;
  }

  button(button: ButtonInfo): void {
    if (this.complete) return;
    if (button.type === 'down') {
      this.held = true;
      this.sumDx = 0;
      this.sumDy = 0;
      this.firstT = null;
      return;
    }
    if (!this.held) return;
    this.held = false;
    if (netCounts(this.sumDx, this.sumDy) < CALIBRATION.MIN_STROKE_COUNTS || this.firstT === null) {
      this.ignored++;
      this.lastLine = 'Çok kısa hareket: sayılmadı.';
      return;
    }
    const stroke: Stroke = { dx: this.sumDx, dy: this.sumDy, durationMs: roundTo(this.lastT - this.firstT, 3) };
    this.strokes[this.phaseIndex]!.push(stroke);
    this.lastLine = this.describe(stroke);
    while (
      this.phaseIndex < this.phases.length &&
      this.strokes[this.phaseIndex]!.length >= this.phases[this.phaseIndex]!.count
    ) {
      this.phaseIndex++;
    }
    if (this.phaseIndex >= this.phases.length) this.complete = true;
  }

  frame(): void {}

  hud(): HudModel {
    const index = Math.min(this.phaseIndex, this.phases.length - 1);
    const phase = this.phases[index]!;
    const done = this.strokes[index]!.length;
    const label = phase.label ? `${phase.label} ` : '';
    const lines = [phase.instruction];
    if (this.held) lines.push(`Sayım: ${fmt(netCounts(this.sumDx, this.sumDy), 0)}`);
    else if (this.lastLine) lines.push(`Son: ${this.lastLine}`);
    const spread = this.phaseSpread();
    if (spread) lines.push(spread);
    return {
      title: this.title,
      progress: this.complete ? 'Tamamlandı' : `${label}${done + 1} / ${phase.count}`,
      lines,
      hint: EXIT_HINT,
    };
  }

  /** How much the strokes of the phase shown on the stage differ, once there are two of them. */
  private phaseSpread(): string | null {
    // After the last stroke of a phase the stage already shows the next one; look at the phase just finished then.
    let index = Math.min(this.phaseIndex, this.phases.length - 1);
    if (this.strokes[index]!.length === 0 && index > 0) index--;
    const limit = this.phases[index]!.spreadLimit;
    const done = this.strokes[index]!;
    if (limit === undefined || done.length < 2) return null;
    const spread = spreadFraction(done.map((s) => netCounts(s.dx, s.dy))) ?? 0;
    const label = this.phases[index]!.label ? `${this.phases[index]!.label}: ` : '';
    const verdict = spread > limit ? ' Kaydırmalar aynı yolu kat etmiyor.' : '';
    return `${label}tekrarlar arası fark %${fmt(spread * 100, 1)} (sınır %${fmt(limit * 100, 1)}).${verdict}`;
  }

  result(): StrokeStepResult | null {
    if (!this.complete) return null;
    return { phases: this.strokes.map((s) => s.slice()), ignored: this.ignored, jumps: this.jumps };
  }
}

/* -------------------------------------------------------------------- turn */

export interface TurnStepResult {
  /** Yaw at the end of each stroke, measured from the marker. Signed: positive is a turn to the right. */
  yawsDeg: number[];
  ignored: number;
}

/**
 * Step 3: with the sensitivity that makes the stop-to-stop movement one full turn, the
 * crosshair must come back to the marker. The view turns only while the button is held and
 * starts each stroke on the marker, so what is left on screen at release is the residual.
 */
export class TurnStep implements Step<TurnStepResult> {
  readonly id = 'turn';
  readonly showMarker = true;
  complete = false;

  private readonly yaws: number[] = [];
  private held = false;
  private sumDx = 0;
  private ignored = 0;
  private lastLine = '';

  constructor(private readonly repeats: number = CALIBRATION.TURN_REPEATS) {}

  begin(core: InputCore): void {
    core.applyToAim = false;
    core.aim.reset();
  }

  move(move: MoveInfo): void {
    if (this.held) this.sumDx += move.dx;
  }

  button(button: ButtonInfo, core: InputCore): void {
    if (this.complete) return;
    if (button.type === 'down') {
      this.held = true;
      this.sumDx = 0;
      core.aim.reset();
      core.applyToAim = true;
      return;
    }
    if (!this.held) return;
    this.held = false;
    core.applyToAim = false;
    if (Math.abs(this.sumDx) < CALIBRATION.MIN_STROKE_COUNTS) {
      this.ignored++;
      this.lastLine = 'Çok kısa hareket: sayılmadı.';
      core.aim.reset();
      return;
    }
    const yaw = core.aim.yawDeg;
    this.yaws.push(yaw);
    const residual = turnResidualDeg(yaw);
    this.lastLine = `${fmt(Math.abs(yaw), 1)}° döndü, kalan ${residual >= 0 ? '+' : '−'}${fmt(Math.abs(residual), 1)}°`;
    if (this.yaws.length >= this.repeats) this.complete = true;
  }

  frame(): void {}

  hud(core: InputCore): HudModel {
    const lines = ['Mouse’u dayamaya yasla, sol tuşu basılı tut, öteki dayamaya kaydır, bırak.', 'Ekrana göre durma: mouse dayamaya değince bırak.'];
    if (this.held) lines.push(`Dönüş: ${fmt(Math.abs(core.aim.yawDeg), 1)}°`);
    else if (this.lastLine) lines.push(`Son: ${this.lastLine}`);
    return {
      title: '360° doğrulaması',
      progress: this.complete ? 'Tamamlandı' : `${this.yaws.length + 1} / ${this.repeats}`,
      lines,
      hint: EXIT_HINT,
    };
  }

  result(): TurnStepResult | null {
    if (!this.complete) return null;
    return { yawsDeg: this.yaws.slice(), ignored: this.ignored };
  }
}

/* ------------------------------------------------------------------- click */

export interface ClickStepResult {
  summary: ClickOrderSummary;
  clicks: ClickAnalysis[];
}

/** Step 5: click while the mouse keeps moving; checks that no older movement arrives after a click. */
export class ClickStep implements Step<ClickStepResult> {
  readonly id = 'click-order';
  readonly showMarker = false;
  complete = false;

  private readonly clicks: ClickRecord[] = [];
  private lastClickNow = 0;

  constructor(private readonly target: number = CALIBRATION.CLICK_TEST_CLICKS) {}

  begin(): void {}

  move(): void {}

  button(button: ButtonInfo): void {
    if (this.complete || button.type !== 'down' || this.clicks.length >= this.target) return;
    this.clicks.push({ timestamp: button.t, logIndex: button.logIndex, lagMs: button.now - button.t });
    this.lastClickNow = button.now;
  }

  frame(now: number): void {
    if (this.complete || this.clicks.length < this.target) return;
    // Keep listening a little: a movement older than the last click may still be on its way.
    if (now - this.lastClickNow >= CALIBRATION.CLICK_POST_ROLL_MS) this.complete = true;
  }

  hud(): HudModel {
    return {
      title: 'Olay sırası testi',
      progress: `${Math.min(this.clicks.length, this.target)} / ${this.target} tıklama`,
      lines: ['Mouse’u durdurmadan daireler çiz ve çizerken sol tuşa tıkla.', 'Tıklarken mouse hareket ediyor olmalı.'],
      hint: EXIT_HINT,
    };
  }

  result(core: InputCore): ClickStepResult | null {
    if (!this.complete) return null;
    const log = core.log;
    const counts = new Float64Array(log.length);
    for (let i = 0; i < log.length; i++) counts[i] = Math.abs(log.dx[i]!) + Math.abs(log.dy[i]!);
    const moveLog = { timestamps: log.t.subarray(0, log.length), counts };
    return {
      summary: summarizeClickOrder(moveLog, this.clicks),
      clicks: this.clicks.map((c) => analyzeClick(moveLog, c)),
    };
  }
}

/* --------------------------------------------------------------- free look */

/** Free look: no measurement, just the view and live numbers. Never completes; Esc ends it. */
export class FreeLookStep implements Step<null> {
  readonly id = 'free-look';
  readonly complete = false;

  private frameDeltas: number[] = [];
  private windowStart = 0;
  private windowSubs = 0;
  private rateLine = '';

  constructor(
    private readonly sensitivity: number,
    private readonly mYaw: number,
    readonly showMarker: boolean = true,
  ) {}

  begin(): void {}

  move(move: MoveInfo): void {
    this.windowSubs += move.subsMatch ? move.subCount : 1;
  }

  button(): void {}

  frame(now: number, deltaMs: number): void {
    if (deltaMs > 0) this.frameDeltas.push(deltaMs);
    if (this.windowStart === 0) this.windowStart = now;
    const span = now - this.windowStart;
    if (span < 1000) return;
    const stats = frameStats(this.frameDeltas);
    const late = stats ? `${fmt(stats.lateFraction * 100, 1)}% geç (${FRAMES.LATE_FACTOR}× medyan üstü)` : '';
    this.rateLine = `${fmt((this.windowSubs / span) * 1000, 0)} olay/s · ${stats ? fmt(stats.hz, 1) : '—'} Hz ${late}`;
    this.frameDeltas = [];
    this.windowStart = now;
    this.windowSubs = 0;
  }

  hud(core: InputCore): HudModel {
    const yaw = core.aim.yawDeg;
    const wrapped = ((yaw % 360) + 360) % 360;
    return {
      title: 'Serbest bakış',
      progress: `sens ${this.sensitivity} · m_yaw ${this.mYaw}`,
      lines: [
        `Yatay ${fmt(wrapped, 2)}° (toplam ${fmt(yaw, 1)}°) · dikey ${fmt(core.aim.pitchDeg, 2)}°`,
        `Sayım Σdx ${fmt(core.counters.sumDx, 0)} · Σdy ${fmt(core.counters.sumDy, 0)}`,
        this.rateLine,
      ].filter((line) => line !== ''),
      hint: EXIT_HINT,
    };
  }

  result(): null {
    return null;
  }
}
