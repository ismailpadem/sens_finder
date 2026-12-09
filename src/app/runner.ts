/**
 * Runs one step on the stage: takes the raw pointer lock and fullscreen, feeds the step with
 * mouse events and frame times, and gives both back when the step ends.
 *
 * Input reaches a step only while a raw lock and fullscreen are both held (spec rule 3).
 * Losing either one ends the step; nothing is measured in a half-entered state.
 */
import type { HudModel, Step } from '../calibration/steps';
import { IMMERSIVE } from '../config';
import type { AimConversion } from '../core/input';
import { requestRawLock, type LockOutcome, type Recorder } from '../input/recorder';
import type { Engine } from '../render/engine';
import type { SceneModel } from '../tasks/scene';

export type RunnerPhase = 'idle' | 'entering' | 'waiting-click' | 'running';

export interface RunnerSnapshot {
  phase: RunnerPhase;
  hud: HudModel | null;
  /** Why the stage waits for a click. Turkish; shown to the user. */
  notice: string | null;
}

export type AbortReason =
  /** Another step is already running. */
  | 'busy'
  /** Cancelled before the step began. */
  | 'cancelled'
  /** The pointer lock or fullscreen ended while the step ran (Esc, Alt+Tab). */
  | 'lock-lost'
  | 'fullscreen-lost'
  /** The step finished without enough data for a result. */
  | 'no-data';

export type StepOutcome<R> =
  | { status: 'completed'; result: R }
  /**
   * @param began   true when input had started to flow, which means a raw lock was granted
   * @param partial what the step had collected when the lock or fullscreen was lost, if it keeps such things
   */
  | { status: 'aborted'; reason: AbortReason; began: boolean; partial?: R | null }
  | { status: 'no-raw-input'; detail: string };

interface ActiveRun {
  step: Step<unknown>;
  resolve: (outcome: StepOutcome<unknown>) => void;
  lockOutcome: LockOutcome | null;
  lockPending: boolean;
  fullscreenPending: boolean;
  fullscreenError: string | null;
  /** True once lock or fullscreen was held; losing one after that means the user backed out. */
  heldSomething: boolean;
  began: boolean;
  timer: number;
  lastHud: number;
  lastEpoch: number | undefined;
  removeFrameListener: (() => void) | null;
}

const IDLE: RunnerSnapshot = { phase: 'idle', hud: null, notice: null };

export class Runner {
  private snapshot: RunnerSnapshot = IDLE;
  private readonly listeners = new Set<() => void>();
  private active: ActiveRun | null = null;
  private scene: SceneModel | null = null;

  constructor(
    private readonly engine: Engine,
    private readonly recorder: Recorder,
  ) {
    document.addEventListener('pointerlockchange', this.sync);
    document.addEventListener('pointerlockerror', this.sync);
    document.addEventListener('fullscreenchange', this.sync);
    document.addEventListener('fullscreenerror', this.sync);
    document.addEventListener('keydown', this.handleKey);
    engine.stage.addEventListener('pointerdown', this.handleStagePress);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): RunnerSnapshot => this.snapshot;

  /** The targets and the arrow as drawn on the last frame; null when no step draws any. */
  currentScene(): SceneModel | null {
    return this.scene;
  }

  /**
   * Start a step. Must be called directly from a click handler: the lock and fullscreen
   * requests are made before this function returns.
   */
  start<R>(step: Step<R>, conversion: AimConversion): Promise<StepOutcome<R>> {
    if (this.active) return Promise.resolve({ status: 'aborted', reason: 'busy', began: false });
    const core = this.recorder.core;
    core.reset();
    core.applyToAim = true;
    core.aim.setConversion(conversion);
    core.aim.reset();
    this.engine.setMarkerVisible(step.showMarker);
    return new Promise<StepOutcome<R>>((resolve) => {
      this.active = {
        step,
        resolve: resolve as (outcome: StepOutcome<unknown>) => void,
        lockOutcome: null,
        lockPending: false,
        fullscreenPending: false,
        fullscreenError: null,
        heldSomething: false,
        began: false,
        timer: 0,
        lastHud: 0,
        lastEpoch: step.hudEpoch,
        removeFrameListener: null,
      };
      this.setSnapshot({ phase: 'entering', hud: null, notice: null });
      this.acquire();
    });
  }

  /** Give up before or during a step. */
  cancel(): void {
    const run = this.active;
    if (run) this.finish({ status: 'aborted', reason: 'cancelled', began: run.began });
  }

  private hasRawLock(run: ActiveRun): boolean {
    return document.pointerLockElement === this.engine.canvas && run.lockOutcome?.kind === 'raw';
  }

  private hasFullscreen(): boolean {
    return document.fullscreenElement === this.engine.stage;
  }

  /** Request whatever is missing. Runs synchronously inside a user gesture. */
  private acquire(): void {
    const run = this.active;
    if (!run) return;
    window.clearTimeout(run.timer);

    if (!this.hasRawLock(run) && !run.lockPending) {
      run.lockPending = true;
      run.lockOutcome = null;
      void requestRawLock(this.engine.canvas).then((outcome) => {
        if (this.active !== run) return;
        run.lockPending = false;
        run.lockOutcome = outcome;
        this.evaluate(false);
      });
    }

    if (!this.hasFullscreen() && !run.fullscreenPending) {
      run.fullscreenPending = true;
      run.fullscreenError = null;
      let request: Promise<void>;
      try {
        request = this.engine.stage.requestFullscreen({ navigationUI: 'hide' });
      } catch (error) {
        request = Promise.reject(error);
      }
      request.then(
        () => {
          if (this.active !== run) return;
          run.fullscreenPending = false;
          this.evaluate(false);
        },
        (error: unknown) => {
          if (this.active !== run) return;
          run.fullscreenPending = false;
          run.fullscreenError = error instanceof Error ? error.message : String(error);
          this.evaluate(false);
        },
      );
    }

    run.timer = window.setTimeout(() => this.evaluate(true), IMMERSIVE.ACQUIRE_TIMEOUT_MS);
  }

  private readonly sync = (): void => this.evaluate(false);

  private evaluate(timedOut: boolean): void {
    const run = this.active;
    if (!run) {
      // A lock or fullscreen that arrives after its step has ended must not be left behind.
      this.release();
      return;
    }
    const locked = this.hasRawLock(run);
    const fullscreen = this.hasFullscreen();

    if (this.snapshot.phase === 'running') {
      if (locked && fullscreen) return;
      // Input stops here; a step that keeps partial data hands it over before everything is reset.
      this.recorder.enabled = false;
      const partial = run.step.aborted?.(this.recorder.core) ?? null;
      this.finish({ status: 'aborted', reason: locked ? 'fullscreen-lost' : 'lock-lost', began: true, partial });
      return;
    }

    const lock = run.lockOutcome;
    if (lock && (lock.kind === 'unsupported' || lock.kind === 'unverified')) {
      const detail = lock.kind === 'unsupported' ? lock.message : 'requestPointerLock returned no promise';
      this.finish({ status: 'no-raw-input', detail });
      return;
    }

    if (locked && fullscreen) {
      this.begin(run);
      return;
    }

    const holdsSomething = document.pointerLockElement === this.engine.canvas || fullscreen;
    if (holdsSomething) run.heldSomething = true;
    else if (run.heldSomething && !run.lockPending && !run.fullscreenPending) {
      // Something was held and now nothing is: the user pressed Esc.
      this.finish({ status: 'aborted', reason: 'cancelled', began: false });
      return;
    }

    if ((run.lockPending || run.fullscreenPending) && !timedOut) return;

    let notice = 'Devam etmek için ekrana tıkla.';
    if (lock && lock.kind === 'error') {
      notice = `Fare kilidi alınamadı (${lock.name}). Esc’ten hemen sonra tarayıcı kısa süre izin vermez; biraz bekleyip ekrana tıkla.`;
    } else if (!fullscreen && run.fullscreenError) {
      notice = 'Tam ekran açılamadı. Devam etmek için ekrana tıkla.';
    } else if (!locked) {
      notice = 'Fare kilidi için ekrana tıkla.';
    }
    this.setSnapshot({ phase: 'waiting-click', hud: null, notice });
  }

  private readonly handleStagePress = (event: PointerEvent): void => {
    const run = this.active;
    if (!run || this.snapshot.phase !== 'waiting-click') return;
    if (event.target instanceof Element && event.target.closest('[data-stage-cancel]')) {
      this.cancel();
      return;
    }
    this.setSnapshot({ phase: 'entering', hud: null, notice: null });
    this.acquire();
  };

  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.active || this.snapshot.phase === 'running') return;
    this.cancel();
  };

  private begin(run: ActiveRun): void {
    window.clearTimeout(run.timer);
    run.began = true;
    const core = this.recorder.core;
    const step = run.step;
    step.begin(core);
    this.recorder.onMove = (move) => step.move(move, core);
    this.recorder.onButton = (button) => step.button(button, core);
    this.recorder.enabled = true;
    run.removeFrameListener = this.engine.onFrame((now, deltaMs) => {
      if (this.active !== run) return;
      step.frame(now, deltaMs, core);
      // Drawn in this same frame: a target appears on the frame whose time the step recorded for it.
      this.scene = step.scene?.() ?? null;
      this.engine.setTaskScene(this.scene);
      if (step.complete) {
        const result = step.result(core);
        this.finish(
          result === null
            ? { status: 'aborted', reason: 'no-data', began: true }
            : { status: 'completed', result },
        );
        return;
      }
      if (now - run.lastHud >= IMMERSIVE.HUD_INTERVAL_MS || step.hudEpoch !== run.lastEpoch) {
        run.lastHud = now;
        run.lastEpoch = step.hudEpoch;
        this.setSnapshot({ phase: 'running', hud: step.hud(core), notice: null });
      }
    });
    this.setSnapshot({ phase: 'running', hud: step.hud(core), notice: null });
  }

  private finish(outcome: StepOutcome<unknown>): void {
    const run = this.active;
    if (!run) return;
    this.active = null;
    window.clearTimeout(run.timer);
    run.removeFrameListener?.();
    this.recorder.enabled = false;
    this.recorder.onMove = null;
    this.recorder.onButton = null;
    this.recorder.core.applyToAim = true;
    // Back to the default view, so the preview does not keep the direction the step ended in.
    this.recorder.core.aim.reset();
    this.engine.setMarkerVisible(false);
    this.scene = null;
    this.engine.setTaskScene(null);
    this.release();
    this.setSnapshot(IDLE);
    run.resolve(outcome);
  }

  /** Give the pointer and the screen back. */
  private release(): void {
    if (document.pointerLockElement === this.engine.canvas) document.exitPointerLock();
    if (document.fullscreenElement === this.engine.stage) void document.exitFullscreen().catch(() => undefined);
  }

  private setSnapshot(snapshot: RunnerSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}
