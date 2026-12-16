/**
 * From stored sessions and blocks to what the session screen shows: the input of the estimate,
 * one row per block, and the copyable report. Nothing here is stored; all of it is computed
 * from the raw records each time.
 */
import { SCORING, SEARCH } from '../config';
import { cmPer360 } from '../core/math';
import { median, roundTo } from '../core/stats';
import type { BlockDiagnostics } from '../scoring/diagnostics';
import { scoreUnits, type SubScores } from '../scoring/scores';
import { isScorable, unitsOf } from '../scoring/units';
import { estimate, sensNotes, type Estimate, type EstimateChecks, type SensNotes, type SessionInput, type Weights } from '../search/estimate';
import { openingOrder, orderAffected, type OpeningOrder } from '../search/protocol';
import type { BlockRecord } from '../storage/blocks';
import { neighbourOrders, plannedBlocks, type SessionRecord } from '../storage/sessions';
import { summarizeBlock, type SuspectReason } from '../tasks/summary';
import type { BlockStatus } from '../tasks/types';

/** The local calendar day of a wall-clock time, 'YYYY-MM-DD'. */
export function localDay(iso: string): string {
  const date = new Date(iso);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The blocks of a session in the order they were played. */
export function blocksOf(session: Pick<SessionRecord, 'id'>, blocks: readonly BlockRecord[]): BlockRecord[] {
  return blocks.filter((block) => block.sessionId === session.id).sort((a, b) => (a.sessionOrder ?? 0) - (b.sessionOrder ?? 0));
}

const oldestFirst = <T extends Pick<SessionRecord, 'startedAt'>>(sessions: readonly T[]): T[] =>
  sessions.slice().sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));

/** The positions of a session's blocks that the order of play is taken to have spoiled (SEARCH.ORDER_AFFECTED). */
export function orderAffectedOf(session: Pick<SessionRecord, 'id' | 's0'>, blocks: readonly BlockRecord[]): number[] {
  return orderAffected(
    session.s0,
    blocksOf(session, blocks).map((block) => ({ order: block.sessionOrder ?? 0, sensitivity: block.sensitivity })),
  );
}

/**
 * What the estimate is computed from: every session, oldest first, with its blocks that may be
 * scored. A session left out of the calculation on the history screen is not among them, and
 * neither is a block that the order of play is taken to have spoiled (SEARCH.ORDER_AFFECTED).
 * @param orderRule false: such blocks are kept, to show what the answer was before the rule
 */
export function sessionInputs(sessions: readonly SessionRecord[], blocks: readonly BlockRecord[], orderRule = true): SessionInput[] {
  return oldestFirst(sessions)
    .filter((session) => session.excluded !== true)
    .map((session) => {
      const affected = orderRule ? orderAffectedOf(session, blocks) : [];
      return {
        id: session.id,
        day: localDay(session.startedAt),
        s0: session.s0,
        plannedBlocks: plannedBlocks(session),
        blocks: blocksOf(session, blocks)
          .filter((block) => isScorable(block.validity) && !affected.includes(block.sessionOrder ?? 0))
          .map((block) => ({ order: block.sessionOrder ?? 0, sensitivity: block.sensitivity, units: unitsOf(block) })),
      };
    });
}

/** The blocks of the sessions in the calculation that the order of play is taken to have spoiled, oldest first. */
export function orderAffectedBlocks(sessions: readonly SessionRecord[], blocks: readonly BlockRecord[]): Array<{ sessionId: string; session: number; order: number; sensitivity: number }> {
  return oldestFirst(sessions)
    .filter((session) => session.excluded !== true)
    .flatMap((session, s) => {
      const affected = orderAffectedOf(session, blocks);
      return blocksOf(session, blocks)
        .filter((block) => affected.includes(block.sessionOrder ?? 0))
        .map((block) => ({ sessionId: session.id, session: s, order: block.sessionOrder ?? 0, sensitivity: block.sensitivity }));
    });
}

/**
 * The order of the opening pair of the profile's last session (spec section 13), which the next
 * session reverses: the newest session, part of the calculation or not, whose two neighbours were
 * both played (blocks 2 and 4 since 16 December 2026, blocks 2 and 3 before). null when there is
 * none: the next session draws its order.
 */
export function lastOpening(sessions: readonly SessionRecord[], blocks: readonly BlockRecord[]): OpeningOrder | null {
  for (const session of oldestFirst(sessions).reverse()) {
    const played = blocksOf(session, blocks);
    const [firstOrder, secondOrder] = neighbourOrders(session);
    const first = played.find((block) => block.sessionOrder === firstOrder);
    const second = played.find((block) => block.sessionOrder === secondOrder);
    if (first && second) return openingOrder(first.sensitivity, second.sensitivity);
  }
  return null;
}

/**
 * "Mevcut sens" of the spec: the S0 of the last session that was played, whether it is part of
 * the calculation or not. null when there is no session.
 */
export function currentSensitivity(sessions: readonly Pick<SessionRecord, 'startedAt' | 's0'>[]): number | null {
  const ordered = oldestFirst(sessions);
  return ordered[ordered.length - 1]?.s0 ?? null;
}

/**
 * The answer for a profile as the screens show it: computed from the sessions that are part of
 * the calculation, with the profile's weights, and compared with the current sensitivity.
 * null when no session is part of the calculation.
 * @param curves also the curves with their bands, for the graphs of the result screen
 */
export function profileEstimate(sessions: readonly SessionRecord[], blocks: readonly BlockRecord[], weights: Weights, curves = false): Estimate | null {
  const inputs = sessionInputs(sessions, blocks);
  const current = currentSensitivity(sessions);
  if (inputs.length === 0 || current === null) return null;
  return estimate(inputs, { checks: true, curves, weights, current });
}

/** One block of a session as the result table shows it. */
export interface BlockRow {
  id: string;
  order: number;
  sensitivity: number;
  cmPer360: number;
  status: BlockStatus;
  /** False when the block was not measured properly: it has no scores. */
  scorable: boolean;
  reasons: SuspectReason[];
  /** The order of play is taken to have spoiled it (SEARCH.ORDER_AFFECTED): it enters neither the curve nor its session's mean. */
  orderAffected: boolean;
  scores: SubScores | null;
  /** Composite within its session, and the same with the session's trend taken out, relative to the curve's best point. */
  composite: number | null;
  adjusted: number | null;
  fitted: number | null;
  /** The adjusted composite relative to the curve at the current sensitivity: the point drawn in the graph. */
  relative: number | null;
  /** Did the block enter the fit? */
  used: boolean;
  hitRate: number | null;
  /** Flick: medians from the launch to the shot and from the target to the shot. */
  medianMoveMs: number | null;
  medianTotalMs: number | null;
  /** Tracking: steady following (scored), and the whole scored part (information). */
  steadyErrorDeg: number | null;
  wholeErrorDeg: number | null;
  /** Wide turn: median from the target to the hit. */
  turnMs: number | null;
  /** Flick trials that count; among them those with an uncertain launch; trials left out of the score for a flag. */
  flickTrials: number;
  noisy: number;
  flagged: number;
  discarded: number;
}

export function blockRows(session: Pick<SessionRecord, 'id' | 's0'>, blocks: readonly BlockRecord[], result: Estimate | null): BlockRow[] {
  const affected = orderAffectedOf(session, blocks);
  return blocksOf(session, blocks).map((block) => {
    const order = block.sessionOrder ?? 0;
    const summary = summarizeBlock(block);
    const scorable = isScorable(block.validity);
    const units = scorable ? unitsOf(block) : null;
    const point = result?.points.find((p) => p.sessionId === session.id && p.order === order) ?? null;
    return {
      id: block.id,
      order,
      sensitivity: block.sensitivity,
      cmPer360: cmPer360(block.declaredDpi, block.sensitivity, block.mYaw),
      status: block.status,
      scorable,
      reasons: block.validity.reasons,
      orderAffected: affected.includes(order),
      // A block left out by the order rule is still shown with its own scores; only its composite, which is relative to its session, is missing.
      scores: point?.scores ?? (units && affected.includes(order) ? scoreUnits(units) : null),
      composite: point?.composite ?? null,
      adjusted: point?.adjusted ?? null,
      fitted: point?.fitted ?? null,
      relative: point?.relative ?? null,
      used: point?.used ?? false,
      hitRate: summary.flick.hitRate,
      medianMoveMs: summary.flick.medianMovementMs,
      medianTotalMs: units ? median(units.flick.map((unit) => unit.totalMs)) : null,
      steadyErrorDeg: summary.tracking.steadyErrorDeg,
      wholeErrorDeg: summary.tracking.meanErrorDeg,
      turnMs: summary.turns.medianTotalMs,
      flickTrials: summary.flick.trials,
      noisy: summary.flick.noisy,
      flagged: units ? units.flagged.flick + units.flagged.track + units.flagged.turn : 0,
      discarded: summary.discards.discarded,
    };
  });
}

export interface ProfileHardware {
  dpi: number;
  mYaw: number;
  mousepadWidthCm: number;
}

/** Notes for the sensitivity an estimate points at: the recommendation, or the end of the range it asks to go beyond. */
export function notesFor(result: Estimate, hardware: ProfileHardware): SensNotes | null {
  const sens = result.recommended ?? result.target?.sens ?? null;
  return sens === null ? null : sensNotes(sens, hardware);
}

export const SESSION_REPORT_FORMAT = 1;

function withoutCurves(checks: EstimateChecks): unknown {
  const subScores = Object.fromEntries(
    Object.entries(checks.subScores).map(([name, reading]) => {
      if (!reading) return [name, null];
      const { curve: _curve, points: _points, ...rest } = reading;
      return [name, rest];
    }),
  );
  return { ...checks, subScores };
}

const rounded = (_key: string, value: unknown): unknown => (typeof value === 'number' && Number.isFinite(value) ? roundTo(value, 5) : value);

/**
 * "Oturum raporunu kopyala": the sessions with one row per block, and the answer computed from
 * all of them. No trial rows and no mouse reports: those are in the raw export.
 * @param diagnostics per block id, for the blocks whose mouse reports were read
 */
export function buildSessionReport(
  sessions: readonly SessionRecord[],
  blocks: readonly BlockRecord[],
  result: Estimate,
  hardware: ProfileHardware,
  diagnostics: ReadonlyMap<string, BlockDiagnostics>,
  generatedAt: string,
  weights: Weights = SCORING.WEIGHTS,
): string {
  // The curves for the graphs follow from the fit and are left out: the report stays a page of numbers.
  const { points, fit, curve: _curve, checks, ...answer } = result;
  const report = {
    tool: 'cs2-sens-bulucu',
    reportKind: 'session',
    reportFormat: SESSION_REPORT_FORMAT,
    generatedAt,
    hardware,
    constants: {
      weights,
      unscoredReasons: SCORING.UNSCORED_REASONS,
      orderAffected: SEARCH.ORDER_AFFECTED,
      steps: [SEARCH.STEP, SEARCH.FINE_STEP, SEARCH.FAR_STEP],
      bootstrapRepeats: SEARCH.BOOTSTRAP_REPEATS,
      inflationPrior: SEARCH.INFLATION_PRIOR,
      interval: SEARCH.INTERVAL,
      minGain: SEARCH.MIN_GAIN,
    },
    sessions: sessions.map((session) => ({
      id: session.id,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      day: localDay(session.startedAt),
      status: session.status,
      s0: session.s0,
      target: session.target,
      planned: session.planned,
      plannedBlocks: plannedBlocks(session),
      test: session.test,
      excluded: session.excluded === true,
      imported: session.importedAt !== undefined,
      blocks: blockRows(session, blocks, result).map((row) => ({ ...row, diagnostics: diagnostics.get(row.id) ?? null })),
    })),
    estimate: {
      ...answer,
      checks: checks ? withoutCurves(checks) : null,
      fit,
      notes: notesFor(result, hardware),
      fittedBlocks: points.filter((point) => point.used).length,
    },
  };
  return JSON.stringify(report, rounded, 1);
}
