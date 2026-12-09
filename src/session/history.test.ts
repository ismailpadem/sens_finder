import { describe, expect, it } from 'vitest';
import { estimate } from '../search/estimate';
import { sessionInputs } from './analysis';
import { historyRows } from './history';
import { playStoredSession, TEST_S0, type StoredSession } from './testSession';

const FAST = { repeats: 60 };

let a: StoredSession | null = null;
let b: StoredSession | null = null;
let c: StoredSession | null = null;
/** A complete first session. */
const first = (): StoredSession => (a ??= playStoredSession('s1', '2026-12-10T18:15:00.000Z'));
/** A session of the next day, broken off a few trials into its second block. */
function cut(): StoredSession {
  if (!b) {
    let rested = false;
    let inSecond = false;
    b = playStoredSession(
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
  return b;
}
/** A complete session of the third day, planned around a higher sensitivity. */
const third = (): StoredSession => (c ??= playStoredSession('s3', '2026-12-12T18:00:00.000Z', { seed: 11, target: 1.7 }));

const all = () => ({
  sessions: [third().session, first().session, cut().session],
  blocks: [...cut().blocks, ...third().blocks, ...first().blocks],
});

describe('the history of a profile', () => {
  it('lists every session oldest first with what was played in it', () => {
    const { sessions, blocks } = all();
    const rows = historyRows(sessions, blocks, FAST);
    expect(rows.map((row) => [row.number, row.session.id])).toEqual([
      [1, 's1'],
      [2, 's2'],
      [3, 's3'],
    ]);
    expect(rows.map((row) => [row.played, row.scorable])).toEqual([
      [6, 6],
      [2, 1],
      [6, 6],
    ]);
    expect(rows[0]!.tested).toEqual([Math.min(...first().session.planned), Math.max(...first().session.planned)]);
    expect(rows[1]!.tested![0]).toBeLessThanOrEqual(TEST_S0);
    expect(rows.every((row) => row.included)).toBe(true);
  });

  it('gives the combined estimate as it stood after each session', () => {
    const { sessions, blocks } = all();
    const rows = historyRows(sessions, blocks, FAST);
    const inputs = sessionInputs(sessions, blocks);
    rows.forEach((row, i) => {
      const expected = estimate(inputs.slice(0, i + 1), FAST);
      expect(row.after!.verdict).toBe(expected.verdict);
      expect(row.after!.target).toEqual(expected.target);
      expect(row.after!.gain).toEqual(expected.gain);
      // Compared with the sensitivity that was in use when that session was played.
      expect(row.after!.current).toBe(row.session.s0);
    });
    // One scored block is not a curve: the second session changes nothing, and says so.
    expect(rows.map((row) => row.fitted)).toEqual([true, false, true]);
    expect(rows.map((row) => row.after!.sessions)).toEqual([1, 1, 2]);
    expect(rows[0]!.change).toBeNull();
    expect(rows[1]!.change!).toBeCloseTo(0, 12);
    // The third session tested higher sensitivities, and the simulated player gets better all the way up.
    expect(rows[2]!.after!.tested![1]).toBeGreaterThan(rows[0]!.after!.tested![1]);
    expect(rows[2]!.change!).toBeCloseTo(rows[2]!.after!.target!.sens / rows[0]!.after!.target!.sens - 1, 12);
    expect(rows[2]!.change!).toBeGreaterThan(0);
  });

  it('leaves a session out of every estimate when it is marked so, and still lists it', () => {
    const { sessions, blocks } = all();
    const marked = sessions.map((session) => (session.id === 's1' ? { ...session, excluded: true } : session));
    const rows = historyRows(marked, blocks, FAST);
    expect(rows.map((row) => row.included)).toEqual([false, true, true]);
    expect(rows[0]!).toMatchObject({ number: 1, played: 6, scorable: 6, after: null, fitted: false, change: null });
    // The second session alone gives no curve; the third is then the only one in the fit.
    expect(rows[1]!.after!.verdict).toBe('insufficient');
    expect(rows[1]!.change).toBeNull();
    expect(rows[2]!.after!.sessions).toBe(1);
    expect(rows[2]!.after!.target).toEqual(estimate(sessionInputs([third().session], third().blocks), FAST).target);
    expect(rows[2]!.change).toBeNull();
  });

  it('is empty for a profile without sessions', () => {
    expect(historyRows([], [], FAST)).toEqual([]);
  });
});
