/**
 * One session of the sensitivity search (spec section 13), run as a single step on the stage:
 * seven blocks with a rest between them, without leaving fullscreen.
 *
 * The test is blind. While it runs, the stage says "Blok 3 / 7" and nothing about the
 * sensitivity or its multiplier; the values are shown when the session is over.
 *
 * The blocks are equally hard: they share the flick targets and the tracking legs, each in its
 * own order and mirrored. Blocks 4 to 7 are chosen once the first three have been scored.
 * A session that is broken off keeps the blocks it had finished.
 */
import type { HudModel, Step } from '../calibration/steps';
import { SCORING, SEARCH, TASKS } from '../config';
import type { InputCore, MoveInfo } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { compositeScores, scoreUnits, type SubScoreName, type SubScores } from '../scoring/scores';
import { isScorable, unitsOf } from '../scoring/units';
import { planClosing, planOpening, type Hardware, type OpeningOrder } from '../search/protocol';
import { BlockStep, planSessionTasks, type SessionTasks } from '../tasks/block';
import { streamFor } from '../tasks/rng';
import { EMPTY_SCENE, type SceneModel } from '../tasks/scene';
import type { ShotResolution } from '../tasks/shot';
import { blockValidity } from '../tasks/summary';
import type { BlockResult } from '../tasks/types';

export interface SessionBlock {
  /** Position in the session, from 0. */
  order: number;
  sensitivity: number;
  result: BlockResult;
}

export interface SessionOptions {
  /** Fixes the session: its tasks, the order of its blocks and every block's own random choices. */
  seed: number;
  /** The sensitivity in use now: first, middle and last block. */
  s0: number;
  /** T from the sessions before; null in the first session. */
  target: number | null;
  /** The order of the opening pair of the profile's last session, which this one reverses; null or left out: drawn. */
  after?: OpeningOrder | null;
  hardware: Hardware;
  resolution: ShotResolution;
  /** Weights of the sub-scores in the composite that the first three blocks are compared by; SCORING.WEIGHTS when left out. */
  weights?: Readonly<Record<SubScoreName, number>>;
  /** Called with every block that left a record, as soon as it has ended: finished blocks are kept whatever happens next. */
  onBlock?: (block: SessionBlock) => void;
}

export type SessionStatus =
  | 'completed'
  /** The pointer lock or fullscreen was lost. */
  | 'aborted'
  /** The timestamp check of the first block did not pass: nothing was scored. */
  | 'timestamp-failed';

export interface SessionResult {
  status: SessionStatus;
  seed: number;
  s0: number;
  target: number | null;
  /** The sensitivities in the order of the blocks, as far as they were decided: three, then seven. */
  planned: number[];
  blocks: SessionBlock[];
}

const NO_SCORES: SubScores = { flick: null, flickTotal: null, tracking: null, turn: null };

/** The scores a block is judged by while the session runs; none for a block that was not measured properly. */
export function liveScores(result: BlockResult): SubScores {
  return isScorable(blockValidity(result)) ? scoreUnits(unitsOf(result)) : NO_SCORES;
}

export class SessionStep implements Step<SessionResult> {
  readonly id = 'session';
  readonly showMarker = false;
  complete = false;

  private readonly tasks: SessionTasks;
  private readonly planned: number[];
  private readonly blocks: SessionBlock[] = [];
  private status: SessionStatus = 'completed';
  private order = 0;
  private block: BlockStep | null = null;
  /** Frame time at which the rest began; null while a block runs. */
  private restSince: number | null = null;
  private lastFrameT = 0;
  private epoch = 0;

  constructor(private readonly options: SessionOptions) {
    this.tasks = planSessionTasks(options.seed);
    this.planned = planOpening(options.s0, options.target, options.hardware, streamFor(options.seed, 'session-order'), options.after ?? null);
  }

  /** Changes whenever the text on the stage must change at once. */
  get hudEpoch(): number {
    return this.epoch * 100000 + (this.block?.hudEpoch ?? 0);
  }

  begin(core: InputCore): void {
    this.startBlock(0, core);
  }

  /** The sensitivity of the block that is running, or that has just ended while the rest lasts. Never shown while the session runs. */
  get sensitivity(): number {
    return this.planned[this.order]!;
  }

  /** The sensitivities decided so far, in the order of the blocks: three, then seven. */
  get plan(): number[] {
    return this.planned.slice();
  }

  move(move: MoveInfo, core: InputCore): void {
    if (!this.complete && this.restSince === null) this.block?.move(move, core);
  }

  button(button: ButtonInfo, core: InputCore): void {
    if (this.complete) return;
    if (this.restSince !== null) {
      // The click that ended the last trial must not end the rest.
      if (button.type === 'down' && button.now - this.restSince >= TASKS.INTRO_MIN_MS) this.startBlock(this.order + 1, core);
      return;
    }
    this.block?.button(button, core);
  }

  frame(now: number, deltaMs: number, core: InputCore): void {
    if (this.complete) return;
    this.lastFrameT = now;
    if (this.restSince !== null) {
      if (now - this.restSince >= SEARCH.BREAK_MS) this.startBlock(this.order + 1, core);
      return;
    }
    const block = this.block;
    if (!block) return;
    block.frame(now, deltaMs, core);
    if (block.complete) this.endBlock(core);
  }

  scene(): SceneModel {
    if (this.complete || this.restSince !== null) return EMPTY_SCENE;
    return this.block?.scene() ?? EMPTY_SCENE;
  }

  hud(): HudModel {
    const count = `Blok ${Math.min(this.order + 1, SEARCH.BLOCKS_PER_SESSION)} / ${SEARCH.BLOCKS_PER_SESSION}`;
    if (this.restSince !== null) {
      const left = Math.max(0, SEARCH.BREAK_MS - (this.lastFrameT - this.restSince));
      return {
        layout: 'center',
        title: 'Mola',
        progress: `${count} bitti`,
        lines: [
          'Elini dinlendir, mouse’u mousepad’in ortasına al.',
          `Sıradaki blok ${Math.ceil(left / 1000)} saniye sonra açılır.`,
          'Sıradaki blokta mouse hızı farklı olabilir; ısınma denemeleri ona alışman içindir.',
        ],
        hint: 'Molayı atlamak için sol tıkla · Esc: oturumu bırak',
      };
    }
    const inner = this.block?.hud();
    if (!inner) return { layout: 'edge', title: count, progress: '', lines: [], hint: 'Esc: oturumu bırak' };
    // Only the number of the block is added: nothing here tells which sensitivity is being played.
    return { ...inner, progress: inner.progress ? `${count} · ${inner.progress}` : count, hint: inner.hint.replace('bloğu bırak', 'oturumu bırak') };
  }

  result(): SessionResult | null {
    return this.blocks.length > 0 ? this.build(this.status) : null;
  }

  /** The lock or fullscreen was lost: the finished blocks, and the unfinished one as far as it got. */
  aborted(core: InputCore): SessionResult | null {
    if (this.restSince === null && this.block && !this.block.complete) {
      const partial = this.block.aborted(core);
      if (partial) this.keep(partial);
    }
    return this.blocks.length > 0 ? this.build('aborted') : null;
  }

  private build(status: SessionStatus): SessionResult {
    return {
      status,
      seed: this.options.seed,
      s0: this.options.s0,
      target: this.options.target,
      planned: this.planned.slice(),
      blocks: this.blocks.slice(),
    };
  }

  private keep(result: BlockResult): void {
    const block: SessionBlock = { order: this.order, sensitivity: this.planned[this.order]!, result };
    this.blocks.push(block);
    this.options.onBlock?.(block);
  }

  private startBlock(order: number, core: InputCore): void {
    this.order = order;
    this.restSince = null;
    this.epoch++;
    const conversion = { sensitivity: this.planned[order]!, mYaw: this.options.hardware.mYaw };
    // Each block keeps its own mouse reports, and starts from the default view at its own sensitivity.
    core.reset();
    core.aim.setConversion(conversion);
    core.aim.reset();
    this.block = new BlockStep({
      seed: Math.floor(streamFor(this.options.seed, `block-${order}`).next() * 2 ** 32),
      tasks: this.tasks,
      conversion,
      resolution: this.options.resolution,
      // The timestamp check runs during the warm-up of the first block of a session (spec section 7).
      checkTimestamps: order === 0,
    });
    this.block.begin();
  }

  private endBlock(core: InputCore): void {
    const result = this.block?.result(core);
    if (!result) {
      this.complete = true;
      return;
    }
    this.keep(result);
    this.epoch++;
    if (result.status === 'timestamp-failed') {
      this.status = 'timestamp-failed';
      this.complete = true;
      return;
    }
    if (this.order + 1 >= SEARCH.BLOCKS_PER_SESSION) {
      this.complete = true;
      return;
    }
    if (this.planned.length <= this.order + 1) {
      // The first blocks are played: the rest of the session is chosen from how they went.
      const scores = compositeScores(this.blocks.map((block) => liveScores(block.result)), 'move', this.options.weights ?? SCORING.WEIGHTS);
      const { s0, target, hardware } = this.options;
      this.planned.push(...planClosing(s0, target, this.planned, scores, hardware, streamFor(this.options.seed, 'session-order-closing')));
    }
    this.restSince = this.lastFrameT;
  }
}
