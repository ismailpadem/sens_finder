import { describe, expect, it } from 'vitest';
import { cmPer360 } from '../core/math';
import { blockDiagnostics } from '../scoring/diagnostics';
import { estimate, type Estimate } from '../search/estimate';
import { exactSession } from '../search/testData';
import { blockRows, blocksOf, buildSessionReport, currentSensitivity, lastOpening, localDay, notesFor, orderAffectedBlocks, orderAffectedOf, profileEstimate, SESSION_REPORT_FORMAT, sessionInputs } from './analysis';
import { openingOrder } from '../search/protocol';
import { neighbourOrders } from '../storage/sessions';
import { playStoredSession, TEST_HARDWARE, TEST_S0, type StoredSession } from './testSession';
import type { BlockRecord } from '../storage/blocks';
import type { SessionRecord } from '../storage/sessions';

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
    expect(blocksOf(whole().session, mixed).map((block) => block.id)).toEqual(['s1-b0', 's1-b1', 's1-b2', 's1-b3', 's1-b4', 's1-b5', 's1-b6']);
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
    expect(inputs[0]!.blocks.map((block) => block.order)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(inputs[0]!.blocks.map((block) => block.sensitivity)).toEqual(whole().session.planned);
    // S0 is played between the neighbours: the order rule has nothing to leave out, and the input is the same without it.
    expect(sessionInputs([cut().session, whole().session], blocks, false)).toEqual(inputs);
    // The session says how many blocks it was planned with; one recorded before 10 December 2026 had six.
    expect(inputs.map((input) => input.plannedBlocks)).toEqual([7, 7]);
    const older = { ...whole().session, search: { ...whole().session.search, BLOCKS_PER_SESSION: 6 } };
    expect(sessionInputs([older], blocks)[0]!.plannedBlocks).toBe(6);
    const { BLOCKS_PER_SESSION: _dropped, ...unnamed } = whole().session.search;
    expect(sessionInputs([{ ...whole().session, search: unnamed }], blocks)[0]!.plannedBlocks).toBe(6);
    expect(inputs[0]!.blocks[0]!.units.flick).toHaveLength(36);
    expect(inputs[0]!.blocks[0]!.units.turn).toHaveLength(6);
    // The block that was broken off is not scored; the one before it is.
    expect(cut().blocks.map((block) => block.status)).toEqual(['completed', 'aborted']);
    expect(inputs[1]!.blocks.map((block) => block.order)).toEqual([0]);
  });

  it('gives the same answer as the session itself computed while it ran', () => {
    // The scores the running session chose its last blocks by come from the same units.
    const { points } = result();
    expect(points.filter((point) => point.used)).toHaveLength(7);
    // S0 was played three times: the trend of the session is fitted with its curvature.
    expect(result().fit!.sessions[0]).toMatchObject({ centre: 3, q: expect.any(Number) });
    expect(result().fit!.parameters).toBe(5);
    expect(result().sessions).toBe(1);
    expect(result().current).toBe(TEST_S0);
  });
});

describe('a block that the order of play is taken to have spoiled', () => {
  const block = (id: string, sessionId: string, order: number, sensitivity: number, scorable = true): BlockRecord =>
    ({ ...whole().blocks[0]!, id, sessionId, sessionOrder: order, sensitivity, ...(scorable ? {} : { status: 'aborted', validity: { ...whole().blocks[0]!.validity, reasons: ['lock-lost'] } }) }) as BlockRecord;
  const session = (id: string, startedAt: string, extra: Partial<SessionRecord> = {}): SessionRecord => ({ ...whole().session, id, startedAt, s0: 0.45, ...extra });

  it('is the third block above S0 right after a second below it, whatever their scores, and whether the second was scored or not', () => {
    const one = session('a', '2026-12-01T10:00:00.000Z');
    const down = [0.45, 0.333, 0.608, 0.45].map((sens, order) => block(`a${order}`, 'a', order, sens));
    expect(orderAffectedOf(one, down)).toEqual([2]);
    // The second block broken off still came before the third.
    const broken = down.map((entry) => (entry.sessionOrder === 1 ? block('a1', 'a', 1, 0.333, false) : entry));
    expect(orderAffectedOf(one, broken)).toEqual([2]);
    // The other way round, the lower neighbour after the higher one: nothing.
    expect(orderAffectedOf(one, [0.45, 0.608, 0.333, 0.45].map((sens, order) => block(`b${order}`, 'a', order, sens)))).toEqual([]);
    // S0 between them, a session cut before its third block, or both neighbours on one side: nothing either.
    expect(orderAffectedOf(one, [0.45, 0.333, 0.45, 0.608].map((sens, order) => block(`c${order}`, 'a', order, sens)))).toEqual([]);
    expect(orderAffectedOf(one, down.slice(0, 2))).toEqual([]);
    expect(orderAffectedOf(one, [0.45, 0.3, 0.4, 0.45].map((sens, order) => block(`d${order}`, 'a', order, sens)))).toEqual([]);
    // Only the second and the third block count: a higher block after a lower one later in the session is not covered.
    expect(orderAffectedOf(one, [0.45, 0.608, 0.333, 0.45, 0.307, 0.357, 0.45].map((sens, order) => block(`e${order}`, 'a', order, sens)))).toEqual([]);
  });

  it('is named for the sessions in the calculation only, oldest first, and leaves the answer as if it had not been played', () => {
    const older = session('a', '2026-12-01T10:00:00.000Z');
    const newer = session('b', '2026-12-02T10:00:00.000Z');
    const out = session('c', '2026-12-03T10:00:00.000Z', { excluded: true });
    const blocks = ['a', 'b', 'c'].flatMap((id) => [0.45, 0.333, 0.608, 0.45].map((sens, order) => block(`${id}${order}`, id, order, sens)));
    expect(orderAffectedBlocks([out, newer, older], blocks)).toEqual([
      { sessionId: 'a', session: 0, order: 2, sensitivity: 0.608 },
      { sessionId: 'b', session: 1, order: 2, sensitivity: 0.608 },
    ]);
    // The estimate sees the session exactly as if the block had never been played: the blocks of a
    // whole session, played as until 16 December 2026, the lower neighbour second and the higher third.
    const { session: s, blocks: played } = whole();
    const adjacent = played.map((entry) => (entry.sessionOrder === 1 ? { ...entry, sensitivity: 0.926 } : entry.sessionOrder === 2 ? { ...entry, sensitivity: 1.688 } : entry));
    const kept = sessionInputs([s], adjacent);
    expect(kept[0]!.blocks.map((entry) => entry.order)).toEqual([0, 1, 3, 4, 5, 6]);
    expect(kept).toEqual(sessionInputs([s], adjacent.filter((entry) => entry.sessionOrder !== 2), false));
    // Its row keeps its own scores, but has no composite and no point in the graph.
    const result = estimate(kept, { repeats: 0 });
    const rows = blockRows(s, adjacent, result);
    expect(rows.map((row) => row.orderAffected)).toEqual([false, false, true, false, false, false, false]);
    expect(rows[2]).toMatchObject({ status: 'completed', scorable: true, used: false, composite: null, adjusted: null, relative: null });
    expect(rows[2]!.scores!.flick).toBeGreaterThan(0);
    expect(rows.filter((row) => row.composite !== null).reduce((sum, row) => sum + row.composite!, 0) / 6).toBeCloseTo(1, 9);
  });
});

describe('the order of the last opening', () => {
  it('is read from the newest session whose two neighbours were both played, part of the calculation or not', () => {
    const { session, blocks } = whole();
    // Since 16 December 2026 the neighbours are blocks 2 and 4, with S0 between them.
    expect(neighbourOrders(session)).toEqual([1, 3]);
    expect(session.planned[2]).toBe(TEST_S0);
    const own = openingOrder(session.planned[1]!, session.planned[3]!);
    expect(lastOpening([session], blocks)).toBe(own);
    expect(lastOpening([{ ...session, excluded: true }], blocks)).toBe(own);
    // The session of the next day was broken off in its second block: the one before it decides.
    expect(lastOpening([cut().session, session], [...cut().blocks, ...blocks])).toBe(own);
    expect(lastOpening([cut().session], cut().blocks)).toBeNull();
    expect(lastOpening([], [])).toBeNull();
    // A newer session that played its pair the other way round decides; the order of the list does not matter.
    const swapped = { ...session, id: 's1b', startedAt: '2026-12-12T18:15:00.000Z' };
    const swappedBlocks = blocks.map((block) => ({
      ...block,
      id: `${block.id}-b`,
      sessionId: 's1b',
      sensitivity: block.sessionOrder === 1 ? blocks.find((other) => other.sessionOrder === 3)!.sensitivity : block.sessionOrder === 3 ? blocks.find((other) => other.sessionOrder === 1)!.sensitivity : block.sensitivity,
    }));
    expect(lastOpening([swapped, session], [...blocks, ...swappedBlocks])).toBe(own === 'down' ? 'up' : 'down');
    // A session recorded before 16 December 2026 played them as blocks 2 and 3, and says nothing about it.
    const { NEIGHBOUR_ORDERS: _dropped, ...older } = session.search;
    const legacy = { ...session, id: 's0', startedAt: '2026-12-09T18:15:00.000Z', search: older };
    expect(neighbourOrders(legacy)).toEqual([1, 2]);
    const legacyBlocks = [0.45, 0.333, 0.608, 0.45].map((sensitivity, order) => ({ ...blocks[0]!, id: `s0-b${order}`, sessionId: 's0', sessionOrder: order, sensitivity }));
    expect(lastOpening([legacy], legacyBlocks)).toBe('down');
    expect(lastOpening([{ ...legacy, search: session.search }], legacyBlocks)).toBe('down');
    expect(lastOpening([{ ...legacy, search: session.search }], legacyBlocks.map((block) => (block.sessionOrder === 3 ? { ...block, sensitivity: 0.3 } : block)))).toBe('up');
  });
});

describe('a session left out of the calculation', () => {
  it('is not part of the input of the estimate, but still says what the current sensitivity is', () => {
    const blocks = [...cut().blocks, ...whole().blocks];
    const out = { ...cut().session, s0: 1.4, excluded: true };
    expect(sessionInputs([out, whole().session], blocks).map((input) => input.id)).toEqual(['s1']);
    // "Mevcut sens" is the S0 of the last session played, whether it is part of the calculation or not.
    expect(currentSensitivity([out, whole().session])).toBe(1.4);
    expect(currentSensitivity([whole().session])).toBe(TEST_S0);
    expect(currentSensitivity([])).toBeNull();
  });

  it('leaves the answer to the other sessions, compared with the current sensitivity', () => {
    const blocks = [...cut().blocks, ...whole().blocks];
    const weights = { flick: 0.7, tracking: 0.2, turn: 0.1 };
    const alone = profileEstimate([whole().session], whole().blocks, weights)!;
    expect(alone.current).toBe(TEST_S0);
    expect(alone.checks).not.toBeNull();
    expect(alone.curve).toBeNull();
    expect(profileEstimate([whole().session], whole().blocks, weights, true)!.curve).not.toBeNull();
    // The later session is left out and was played at another sensitivity: the gain is counted from there.
    const moved = profileEstimate([whole().session, { ...cut().session, s0: 1.4, excluded: true }], blocks, weights)!;
    expect(moved.sessions).toBe(1);
    expect(moved.current).toBe(1.4);
    expect(moved.target).toEqual(alone.target);
    expect(moved.gain!.value).not.toBeCloseTo(alone.gain!.value, 3);
    // Nothing to compute from when every session is left out, or when there is none.
    expect(profileEstimate([{ ...whole().session, excluded: true }], whole().blocks, weights)).toBeNull();
    expect(profileEstimate([], [], weights)).toBeNull();
  });

  it('weighs the sub-scores as the profile says', () => {
    const turnOnly = profileEstimate([whole().session], whole().blocks, { flick: 0, tracking: 0, turn: 1 })!;
    const defaults = profileEstimate([whole().session], whole().blocks, { flick: 0.7, tracking: 0.2, turn: 0.1 })!;
    // The composite of a block is then its turn score over the session's mean.
    const turns = turnOnly.points.map((point) => point.scores.turn!);
    const mean = turns.reduce((sum, value) => sum + value, 0) / turns.length;
    turnOnly.points.forEach((point, i) => expect(point.composite!).toBeCloseTo(turns[i]! / mean, 12));
    expect(turnOnly.points[1]!.composite!).not.toBeCloseTo(defaults.points[1]!.composite!, 6);
  });
});

describe('the rows of the result table', () => {
  it('show every block with its sensitivity, its scores and what they were computed from', () => {
    const rows = blockRows(whole().session, whole().blocks, result());
    expect(rows.map((row) => row.order)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rows.map((row) => row.sensitivity)).toEqual(whole().session.planned);
    expect(rows.every((row) => !row.orderAffected)).toBe(true);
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
      expect(row.relative).not.toBeNull();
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
      sessions: Array<{ id: string; status: string; s0: number; planned: number[]; plannedBlocks: number; day: string; blocks: Array<Record<string, unknown>> }>;
      estimate: Record<string, unknown>;
    };
    expect(report).toMatchObject({ tool: 'cs2-sens-bulucu', reportKind: 'session', reportFormat: SESSION_REPORT_FORMAT, generatedAt: '2026-12-10T19:00:00.000Z', hardware: HARDWARE });
    expect(report.constants).toMatchObject({ weights: { flick: 0.7, tracking: 0.2, turn: 0.1 }, minGain: 0.03, orderAffected: { after: 1, block: 2 } });
    expect(report.sessions.map((s) => [s.id, s.status, s.blocks.length])).toEqual([
      ['s1', 'completed', 7],
      ['s2', 'aborted', 2],
    ]);
    expect(report.sessions[0]!.planned).toEqual(session.planned);
    expect(report.sessions[0]!.blocks.map((block) => block['sensitivity'])).toEqual(session.planned);
    expect(report.sessions[0]!.blocks[0]!['diagnostics']).toMatchObject({ trials: 36 });
    expect(report.sessions[0]!.blocks[1]!['diagnostics']).toBeNull();
    expect(report.sessions[1]!.blocks[1]).toMatchObject({ scorable: false, scores: null });
    expect(report.sessions[0]!.blocks.every((block) => block['orderAffected'] === false)).toBe(true);
    expect(report.estimate).toMatchObject({ verdict: 'extend-up', sessions: 1, current: TEST_S0, recommended: null, fittedBlocks: 7 });
    // Level, slope and curvature of the session's trend, and the two of the shape.
    expect(report.estimate['fit']).toMatchObject({ parameters: 5 });
    expect(report.sessions.map((s) => s.plannedBlocks)).toEqual([7, 7]);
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

  it('leaves the curves of the graphs out, names the weights in use and marks sessions left out or imported', () => {
    const weights = { flick: 0.5, tracking: 0.3, turn: 0.2 };
    const sessions = [whole().session, { ...cut().session, excluded: true, importedAt: '2026-12-12T08:00:00.000Z' }];
    const blocks = [...whole().blocks, ...cut().blocks];
    const full = profileEstimate(sessions, blocks, weights, true)!;
    expect(full.curve).not.toBeNull();
    expect(full.checks!.subScores.flick!.curve).not.toBeNull();
    const report = JSON.parse(buildSessionReport(sessions, blocks, full, HARDWARE, new Map(), '2026-12-12T09:00:00.000Z', weights)) as {
      constants: { weights: unknown };
      sessions: Array<{ id: string; excluded: boolean; imported: boolean; blocks: Array<Record<string, unknown>> }>;
      estimate: { curve?: unknown; checks: { subScores: Record<string, Record<string, unknown>> } };
    };
    expect(report.constants.weights).toEqual(weights);
    expect(report.sessions.map((s) => [s.id, s.excluded, s.imported])).toEqual([
      ['s1', false, false],
      ['s2', true, true],
    ]);
    expect(report.estimate.curve).toBeUndefined();
    const flick = report.estimate.checks.subScores['flick']!;
    expect(flick['curve']).toBeUndefined();
    expect(flick['points']).toBeUndefined();
    expect(flick).toMatchObject({ kind: expect.any(String), sens: expect.any(Number), c: expect.any(Number), gain: { value: expect.any(Number) } });
    // The point of the graph is in the block rows instead.
    expect(report.sessions[0]!.blocks[0]!['relative']).toEqual(expect.any(Number));
    // The blocks of the session left out carry no scores: it is not part of the estimate.
    expect(report.sessions[1]!.blocks[0]).toMatchObject({ scores: null, composite: null });
  });
});
