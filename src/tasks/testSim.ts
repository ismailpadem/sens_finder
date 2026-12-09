/**
 * For the unit tests only: a simulated mouse and browser, and a simple player that works
 * through a block by looking at what the step asks the stage to draw.
 */
import type { HudModel } from '../calibration/steps';
import type { AimConversion } from '../core/input';
import { pitchDegPerCount, yawDegPerCount } from '../core/math';
import { InputCore, type MoveInfo, type PointerLike } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { BlockStep, type BlockOptions } from './block';
import type { Direction, SceneModel } from './scene';

/** The part of a step or task the simulator feeds. */
export interface Receiver {
  move(move: MoveInfo, core: InputCore): void;
  button(button: ButtonInfo, core: InputCore): void;
  frame(now: number, deltaMs: number, core: InputCore): void;
}

export class Sim {
  readonly core = new InputCore();
  /** The clock: event timestamps, handler times and frame times all read it. */
  now = 1000;
  /** 'stacked' gives every sub-event of a main event one coarse timestamp, as Firefox did in phase 0. */
  stamps: 'distinct' | 'stacked' = 'distinct';
  private lastFrame: number | null = null;
  private yawPerCount: number;
  private pitchPerCount: number;

  constructor(
    private readonly receiver: Receiver,
    public conversion: AimConversion = { sensitivity: 1, mYaw: 0.022 },
  ) {
    this.core.aim.setConversion(conversion);
    this.yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
    this.pitchPerCount = pitchDegPerCount(conversion.sensitivity);
  }

  /** The player learns that the view now turns at another sensitivity (a session changes it between blocks). */
  follow(conversion: AimConversion): void {
    this.conversion = conversion;
    this.yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
    this.pitchPerCount = pitchDegPerCount(conversion.sensitivity);
  }

  advance(ms: number): void {
    this.now += ms;
  }

  /** One frame at the current time. */
  frame(): void {
    const delta = this.lastFrame === null ? 0 : this.now - this.lastFrame;
    this.lastFrame = this.now;
    this.receiver.frame(this.now, delta, this.core);
  }

  /** Frames every `stepMs` for `durationMs`. */
  run(durationMs: number, stepMs = 4): void {
    for (let elapsed = 0; elapsed < durationMs; elapsed += stepMs) {
      this.advance(stepMs);
      this.frame();
    }
  }

  /**
   * One main pointermove with `parts` sub-events 1 ms apart, the last one stamped `t`.
   * @param t timestamp of the event; the handler runs at the current time
   */
  move(dx: number, dy: number, parts = 1, t: number = this.now): void {
    const subs: PointerLike[] = [];
    for (let i = 0; i < parts; i++) {
      const sx = Math.round((dx * (i + 1)) / parts) - Math.round((dx * i) / parts);
      const sy = Math.round((dy * (i + 1)) / parts) - Math.round((dy * i) / parts);
      const stamp = this.stamps === 'stacked' ? Math.floor(t / 16) * 16 : t - (parts - 1 - i);
      subs.push({ timeStamp: stamp, movementX: sx, movementY: sy });
    }
    const main: PointerLike = { timeStamp: subs[subs.length - 1]!.timeStamp, movementX: dx, movementY: dy };
    this.receiver.move(this.core.processMove(main, subs, this.now), this.core);
  }

  /** A left click. @param t timestamp of the pointerdown; the handler runs at the current time */
  click(t: number = this.now): void {
    const logIndex = this.core.log.length;
    this.receiver.button({ type: 'down', t, now: this.now, logIndex }, this.core);
    this.receiver.button({ type: 'up', t, now: this.now, logIndex }, this.core);
  }

  /** Counts that would bring the crosshair onto a direction, rounded to whole counts. */
  countsTo(direction: Direction): { dx: number; dy: number } {
    return {
      dx: Math.round((direction.yawDeg - this.core.aim.yawDeg) / this.yawPerCount),
      dy: Math.round(-(direction.pitchDeg - this.core.aim.pitchDeg) / this.pitchPerCount),
    };
  }

  /** Put the crosshair on a direction with a single mouse event. */
  aimAt(direction: Direction, parts = 1): void {
    const { dx, dy } = this.countsTo(direction);
    if (dx !== 0 || dy !== 0) this.move(dx, dy, parts);
  }

  /** Move towards a direction by at most `maxCounts` on the longer axis. Returns true when the crosshair is on it. */
  stepToward(direction: Direction, maxCounts: number, parts = 4): boolean {
    const { dx, dy } = this.countsTo(direction);
    if (dx === 0 && dy === 0) return true;
    const scale = Math.min(1, maxCounts / Math.max(Math.abs(dx), Math.abs(dy)));
    const sx = scale === 1 ? dx : Math.round(dx * scale);
    const sy = scale === 1 ? dy : Math.round(dy * scale);
    if (sx !== 0 || sy !== 0) this.move(sx, sy, parts);
    return scale === 1;
  }
}

/** The step as the player sees it. */
export interface Playable extends Receiver {
  readonly complete: boolean;
  hud(core: InputCore): HudModel;
  scene(): SceneModel;
}

export interface PlayerOptions {
  /** Frame interval; a function gives every frame its own. */
  frameMs?: number | ((frame: number) => number);
  /** Counts per frame while moving. */
  speed?: number;
  /** Wait between seeing a target and starting to move. */
  reactionMs?: number;
  /** Every n-th flick shot is fired beside the target. 0: never. */
  missEvery?: number;
  /** Stop after this many frames even when the block is not over. */
  maxFrames?: number;
  /** Called once per frame before the player acts; return false to stop playing. */
  onFrame?: (frame: number, hud: HudModel) => boolean | void;
}

/**
 * Plays a step to its end: clicks the instruction cards away, goes to the start point and
 * clicks it, waits for the target, goes there and shoots; follows a tracking target.
 */
export function play(sim: Sim, step: Playable, options: PlayerOptions = {}): number {
  const { speed = 12, reactionMs = 180, missEvery = 0, maxFrames = 400000 } = options;
  let seenAt: number | null = null;
  let cardFrames = 0;
  let shots = 0;
  let frame = 0;
  for (; frame < maxFrames && !step.complete; frame++) {
    const frameMs = typeof options.frameMs === 'function' ? options.frameMs(frame) : (options.frameMs ?? 4);
    sim.advance(frameMs);
    const hud = step.hud(sim.core);
    if (options.onFrame?.(frame, hud) === false) break;
    const scene = step.scene();
    if (hud.layout === 'center') {
      seenAt = null;
      if (++cardFrames * frameMs > 900) {
        sim.click();
        cardFrames = 0;
      }
    } else {
      const start = scene.targets.find((t) => t.kind === 'start');
      const target = scene.targets.find((t) => t.kind === 'target');
      if (start) {
        seenAt = null;
        if (sim.stepToward(start, speed * 4)) sim.click();
      } else if (target && hud.title.startsWith('C')) {
        sim.aimAt(target, 4);
      } else if (target) {
        if (seenAt === null) seenAt = sim.now;
        if (sim.now - seenAt >= reactionMs) {
          const miss = missEvery > 0 && hud.title.startsWith('B') && (shots + 1) % missEvery === 0;
          const goal = miss ? { yawDeg: target.yawDeg, pitchDeg: target.pitchDeg + target.diameterDeg * 2 } : target;
          if (sim.stepToward(goal, speed)) {
            sim.click();
            shots++;
            seenAt = null;
          }
        }
      }
    }
    sim.frame();
  }
  return frame;
}

/** A whole block played by the simulated player; for tests that need a realistic result. */
export function playBlock(
  player: PlayerOptions = {},
  block: Partial<BlockOptions> = {},
  prepare: (sim: Sim) => void = () => undefined,
): { step: BlockStep; sim: Sim; frames: number } {
  const options: BlockOptions = {
    seed: 20261209,
    conversion: { sensitivity: 1, mYaw: 0.022 },
    resolution: 'event',
    checkTimestamps: true,
    ...block,
  };
  const step = new BlockStep(options);
  const sim = new Sim(step, options.conversion);
  prepare(sim);
  step.begin();
  const frames = play(sim, step, player);
  return { step, sim, frames };
}
