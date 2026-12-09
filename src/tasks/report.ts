/** "Blok raporunu kopyala": one block as a compact JSON document. Keys are English. */
import { roundTo } from '../core/stats';
import type { BlockRecord } from '../storage/blocks';
import type { ShotRecord } from './shot';
import { summarizeBlock } from './summary';

export const BLOCK_REPORT_FORMAT = 1;

const r = (value: number | null, decimals = 3): number | null => (value === null ? null : roundTo(value, decimals));

function shotRow(shot: ShotRecord): Record<string, unknown> {
  return {
    hit: shot.hit,
    alongDeg: r(shot.error.alongDeg),
    acrossDeg: r(shot.error.acrossDeg),
    totalDeg: r(shot.error.totalDeg),
    lagMs: r(shot.lagMs),
    lateEvents: shot.lateEvents,
    earlyEvents: shot.earlyEvents,
  };
}

/**
 * The summary, the validity and one short row per trial. The mouse reports and the per-frame
 * tracking samples stay in the browser's storage; the report only says how many there are.
 */
export function buildBlockReport(record: BlockRecord, generatedAt: string): Record<string, unknown> {
  return {
    tool: 'cs2-sens-bulucu',
    reportKind: 'block',
    reportFormat: BLOCK_REPORT_FORMAT,
    generatedAt,
    block: {
      id: record.id,
      profileId: record.profileId,
      kind: record.kind,
      format: record.format,
      startedAt: record.startedAt,
      endedAt: record.endedAt,
      durationMs: r(record.endedT - record.startedT, 0),
      status: record.status,
      phase: record.phase,
      seed: record.seed,
      sensitivity: record.sensitivity,
      mYaw: record.mYaw,
      declaredDpi: record.declaredDpi,
      view: record.view,
      shotResolution: record.shotResolution,
      moveGateCounts: r(record.moveGateCounts),
      eventCount: record.eventCount,
    },
    validity: record.validity,
    timestampCheck: record.timestampCheck,
    warmupExtensions: record.warmupExtensions,
    frames: record.frames,
    input: record.input,
    summary: summarizeBlock(record),
    warmup: record.warmup.map((t) => ({ hit: t.shot?.hit ?? null, discarded: t.discarded })),
    flick: record.flick.map((t) => ({
      condition: t.conditionId,
      side: t.side,
      attempt: t.attempt,
      distanceDeg: r(t.distanceDeg),
      slopeDeg: r(t.slopeDeg, 1),
      diameterDeg: t.diameterDeg,
      foreperiodMs: r(t.foreperiodMs, 0),
      reactionMs: r(t.reactionMs, 1),
      movementMs: r(t.movementMs, 1),
      discarded: t.discarded,
      flags: t.flags,
      maxFrameMs: r(t.maxFrameMs, 2),
      shot: t.shot ? shotRow(t.shot) : null,
    })),
    tracking: record.tracking.map((round) => ({
      round: round.round,
      scoredMs: r(round.scoredMs, 0),
      meanErrorDeg: r(round.meanErrorDeg),
      onTargetFraction: r(round.onTargetFraction),
      maxFrameMs: r(round.maxFrameMs, 2),
      flags: round.flags,
      reversals: Math.max(0, (round.knots.length - 2) / 2),
      frames: round.samples.t.length,
    })),
    turns: record.turns.map((t) => ({
      angleDeg: t.angleDeg,
      side: t.side,
      attempt: t.attempt,
      reactionMs: r(t.reactionMs, 1),
      turnMs: r(t.turnMs, 1),
      misses: t.misses,
      discarded: t.discarded,
      flags: t.flags,
      maxFrameMs: r(t.maxFrameMs, 2),
    })),
  };
}
