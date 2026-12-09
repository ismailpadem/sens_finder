import { describe, expect, it } from 'vitest';
import { cmPer360 } from '../core/math';
import { blockDiagnostics } from '../scoring/diagnostics';
import { estimate, type Estimate } from '../search/estimate';
import { exactSession } from '../search/testData';
import { blockRows, blocksOf, buildSessionReport, localDay, notesFor, SESSION_REPORT_FORMAT, sessionInputs } from './analysis';
import { playStoredSession, TEST_HARDWARE, TEST_S0, type StoredSession } from './testSession';

const HARDWARE = { ...TEST_HARDWARE, mousepadWidthCm: 45 };

let first: StoredSession | null = null;
/** A complete first session. */
const whole = (): StoredSession => (first ??= playStoredSession('s1', '2026-12-10T18:15:00.000Z'));

let second: StoredSession | null = null;
/** A session of the next day, broken off a few trials into the flick task of its second block. */
function cut(): StoredSession {
  if (!second) {
    let rested = false;
    let inSecond = false;
    second = playStoredSession(
      's2',
      '2026-12-11T19:00:00.000Z',
      { seed: 5 },
      {
        onFrame: (_frame, hud) => {
          if (hud.title === 'Mola') rested = true;
          if (rested && hud.title.startsWith('B')) inSecond = true;
          return !(inSecond && hud.progress.includes('· 5 / 36'));
        },
      },
    );
  }
  return second;
}

let answer: Estimate | null = null;
const result = (): Estimate => (answer ??= estimate(sessionInputs([whole().session], whole().blocks), { repeats: 200, checks: true }));

describe('the day of a session', () => {
  it('is the local calendar day, not the day in UTC', () => {
    expect(localDay(new Date(2026, 11, 10, 23, 30).toISOString())).toBe('2026-12-10');
    expect(localDay(new Date(2026, 11, 11, 0, 30).toISOString())).toBe('2026-12-11');
    expect(localDay(new Date(2027, 0, 5, 12, 0).toISOString())).toBe('2027-01-05');
  });
});

describe('the blocks of a session', () => {
  it('are picked out of the profile’s blocks and put in the order they were played', () => {
    const mixed = [...cut().blocks, ...whole().blocks.slice().reverse()];
    expect(blocksOf(whole().session, mixed).map((block) => block.id)).toEqual(['s1-b0', 's1-b1', 's1-b2', 's1-b3', 's1-b4', 's1-b5']);
    expect(blocksOf(cut().session, mixed).map((block) => block.id)).toEqual(['s2-b0', 's2-b1']);
    expect(blocksOf({ id: 'nobody' }, mixed)).toEqual([]);
  });
});

describe('the input of the estimate', () => {
  it('is every session, oldest first, with the blocks that may be scored', () => {
    const blocks = [...cut().blocks, ...whole().blocks];
    const inputs = sessionInputs([cut().session, whole().session], blocks);
    expect(inputs.map((input) => input.id)).toEqual(['s1', 's2']);
    expect(inputs[0]!.s0).toBe(TEST_S0);
    expect(inputs[0]!.day).toBe(localDay('2026-12-10T18:15:00.000Z'));
    expect(inputs[0]!.blocks.map((block) => block.order)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(inputs[0]!.blocks.map((block) => block.sensitivity)).toEqual(whole().session.planned);
    expect(inputs[0]!.blocks[0]!.units.flick).toHaveLength(36);
    expect(inputs[0]!.blocks[0]!.units.turn).toHaveLength(6);
    // The block that was broken off is not scored; the one before it is.
    expect(cut().blocks.map((block) => block.status)).toEqual(['completed', 'aborted']);
    expect(inputs[1]!.blocks.map((block) => block.order)).toEqual([0]);
  });

  it('gives the same answer as the session itself computed while it ran', () => {
    // The scores the running session chose its last blocks by come from the same units.
    const { points } = result();
    expect(points.filter((point) => point.used)).toHaveLength(6);
    expect(result().sessions).toBe(1);
    expect(result().current).toBe(TEST_S0);
  });
});

describe('the rows of the result table', () => {
  it('show every block with its sensitivity, its scores and what they were computed from', () => {
    const rows = blockRows(whole().session, whole().blocks, result());
    expect(rows.map((row) => row.order)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(rows.map((row) => row.sensitivity)).toEqual(whole().session.planned);
    for (const row of rows) {
      expect(row.cmPer360).toBeCloseTo(cmPer360(800, row.sensitivity, 0.022), 12);
      expect(row).toMatchObject({ status: 'completed', scorable: true, reasons: [], used: true, hitRate: 1, flickTrials: 36, flagged: 0, discarded: 0 });
      // The table's raw figures and the scores say the same thing.
      expect(row.steadyErrorDeg!).toBeCloseTo(1 / row.scores!.tracking!, 6);
      expect(row.turnMs!).toBeCloseTo(1000 / row.scores!.turn!, 6);
      expect(row.medianTotalMs!).toBeGreaterThan(row.medianMoveMs!);
      expect(row.wholeErrorDeg!).toBeGreaterThan(0);
      expect(row.adjusted).not.toBeNull();
      expect(row.fitted).not.toBeNull();
    }
    // The composite is relative to the session: its mean over the blocks is 1.
    expect(rows.reduce((sum, row) => sum + row.composite!, 0) / rows.length).toBeCloseTo(1, 9);
    // The simulated player moves a fixed number of counts per frame: the higher the sensitivity, the sooner it arrives.
    const bySens = rows.slice().sort((a, b) => a.sensitivity - b.sensitivity);
    expect(bySens[bySens.length - 1]!.composite!).toBeGreaterThan(bySens[0]!.composite!);
  });

  it('show a block that was not measured properly without scores', () => {
    const both = [whole().session, cut().session];
    const blocks = [...whole().blocks, ...cut().blocks];
    const joined = estimate(sessionInputs(both, blocks), { repeats: 50 });
    const rows = blockRows(cut().session, blocks, joined);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ order: 1, status: 'aborted', scorable: false, scores: null, composite: null, used: false, medianTotalMs: null });
    expect(rows[1]!.reasons).toContain('lock-lost');
    // One scored block is not a curve: the session does not enter the fit.
    expect(rows[0]).toMatchObject({ order: 0, status: 'completed', scorable: true, used: false });
    expect(joined.sessions).toBe(1);
    // Without an estimate the rows still carry what was measured.
    const bare = blockRows(cut().session, blocks, null);
    expect(bare[0]).toMatchObject({ scores: null, composite: null, used: false, hitRate: 1 });
    expect(bare[0]!.medianMoveMs).toBe(rows[0]!.medianMoveMs);
  });
});

describe('notes for the sensitivity the answer points at', () => {
  it('are about the recommendation, or about the end of the range the answer asks to go beyond', () => {
    // The simulated player gets better all the way up: the answer points at the highest value tested.
    expect(result().verdict).toBe('extend-up');
    const top = Math.max(...whole().session.planned);
    expect(notesFor(result(), HARDWARE)).toEqual({ cmPer360: cmPer360(800, top, 0.022), mousepad: false, outsideResearchRange: false });

    const change = estimate([exactSession('a', '2026-12-10', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { peak: 1.3, c: -1 })], { repeats: 50 });
    expect(change.recommended).toBe(1.3);
    // 1.30 at 400 DPI is 79.9 cm/360: a half turn needs 40 cm of a 45 cm mousepad.
    expect(notesFor(change, { dpi: 400, mYaw: 0.022, mousepadWidthCm: 45 })).toMatchObject({ mousepad: true, outsideResearchRange: false });
    expect(notesFor(change, { dpi: 300, mYaw: 0.022, mousepadWidthCm: 90 })).toMatchObject({ mousepad: false, outsideResearchRange: true });

    const none = estimate([], { repeats: 10 });
    expect(none.verdict).toBe('insufficient');
    expect(notesFor(none, HARDWARE)).toBeNull();
  });
});

describe('the session report', () => {
  it('carries the sessions block by block and the answer, without trial rows or mouse reports', () => {
    const { session, blocks, events } = whole();
    const firstBlock = blocks[0]!;
    const reports = events.get(firstBlock.id)!;
    const diagnostics = new Map([[firstBlock.id, blockDiagnostics(firstBlock, { t: reports.t, dx: reports.dx, dy: reports.dy, length: reports.t.length })]]);
    const text = buildSessionReport([session, cut().session], [...blocks, ...cut().blocks], result(), HARDWARE, diagnostics, '2026-12-10T19:00:00.000Z');
    const report = JSON.parse(text) as {
      tool: string;
      reportKind: string;
      reportFormat: number;
      generatedAt: string;
      hardware: unknown;
      constants: { weights: unknown; minGain: number };
      sessions: Array<{ id: string; status: string; s0: number; planned: number[]; day: string; blocks: Array<Record<string, unknown>> }>;
      estimate: Record<string, unknown>;
    };
    expect(report).toMatchObject({ tool: 'cs2-sens-bulucu', reportKind: 'session', reportFormat: SESSION_REPORT_FORMAT, generatedAt: '2026-12-10T19:00:00.000Z', hardware: HARDWARE });
    expect(report.constants).toMatchObject({ weights: { flick: 0.7, tracking: 0.2, turn: 0.1 }, minGain: 0.03 });
    expect(report.sessions.map((s) => [s.id, s.status, s.blocks.length])).toEqual([
      ['s1', 'completed', 6],
      ['s2', 'aborted', 2],
    ]);
    expect(report.sessions[0]!.planned).toEqual(session.planned);
    expect(report.sessions[0]!.blocks.map((block) => block['sensitivity'])).toEqual(session.planned);
    expect(report.sessions[0]!.blocks[0]!['diagnostics']).toMatchObject({ trials: 36 });
    expect(report.sessions[0]!.blocks[1]!['diagnostics']).toBeNull();
    expect(report.sessions[1]!.blocks[1]).toMatchObject({ scorable: false, scores: null });
    expect(report.estimate).toMatchObject({ verdict: 'extend-up', sessions: 1, current: TEST_S0, recommended: null, fittedBlocks: 6 });
    expect(report.estimate['fit']).toMatchObject({ parameters: 4 });
    expect(report.estimate['checks']).toMatchObject({ totalTimeAgrees: true, noisyShare: 0 });
    expect(report.estimate['notes']).toMatchObject({ mousepad: false });
    // A summary to paste, not the raw data.
    expect(report.estimate['points']).toBeUndefined();
    expect(text).not.toContain('"flick": [');
    expect(text).not.toContain('"samples"');
    expect(text.length).toBeLessThan(40000);
    // Numbers are rounded to five decimals.
    expect(/\d\.\d{7,}/.test(text)).toBe(false);
  });
});
