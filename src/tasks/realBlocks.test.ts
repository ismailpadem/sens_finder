/**
 * The two blocks the user played on 9 December 2026, as exported with "Ham bloğu dosyaya aktar":
 * every mouse report and every trial. The first was recorded with movement-start rule 1, whose
 * fault it showed; the second with the launch rule. What the rules say about real hands is
 * pinned down here.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz3/cs2-sens-blok-20261209-161956-sens0.45.json?raw';
import secondText from '../../faz3/cs2-sens-blok-20261209-171841-sens0.45.json?raw';
import { TASKS } from '../config';
import { median } from '../core/stats';
import { parseBlockExport } from '../storage/blockExport';
import type { EventsView, Launch } from './movement';
import { discardFor, relaunchFlick, relaunchTurn } from './reanalyse';
import { summarizeBlock } from './summary';
import { reversalShare } from './trackingError';

function load(text: string) {
  const { record, events } = parseBlockExport(text);
  const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
  const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
  const flick = record.flick.map((trial) => ({ trial, launch: relaunchFlick(trial, view, conversion) }));
  const warmup = record.warmup.map((trial) => ({ trial, launch: relaunchFlick(trial, view, conversion) }));
  const turns = record.turns.map((trial) => ({ trial, launch: relaunchTurn(trial, view, conversion) }));
  return { record, view, conversion, flick, warmup, turns };
}

const first = load(firstText);
const second = load(secondText);
const reaction = (row: { trial: { onsetT: number }; launch: Launch | null }): number => row.launch!.t - row.trial.onsetT;

describe('the first real block, recorded with rule 1', () => {
  it('is the block of the report: sens 0.45, 82 728 mouse reports', () => {
    expect(first.record.sensitivity).toBe(0.45);
    expect(first.record.declaredDpi).toBe(1600);
    expect(first.record.movementStartRule).toBeUndefined();
    expect(first.view.length).toBe(82728);
    expect([first.record.warmup.length, first.record.flick.length, first.record.turns.length]).toEqual([12, 48, 9]);
  });

  it('lost 18 of 69 attempts as early starts, most of them pinned to the limit of the search', () => {
    const discarded = (list: ReadonlyArray<{ discarded: string | null }>): number => list.filter((t) => t.discarded === 'early-start').length;
    expect([discarded(first.record.warmup), discarded(first.record.flick), discarded(first.record.turns)]).toEqual([2, 13, 3]);
    const pinned = first.record.flick.filter((t) => t.discarded !== null && t.reactionMs! >= -25 && t.reactionMs! <= -19);
    expect(pinned).toHaveLength(10);
  });

  it('keeps every attempt under the launch rule: none is an early start', () => {
    for (const row of [...first.warmup, ...first.flick]) {
      expect(discardFor(row.launch, row.trial.onsetT, row.trial.shot !== null), `flick ${row.trial.planIndex}.${row.trial.attempt}`).toBeNull();
    }
    for (const row of first.turns) expect(discardFor(row.launch, row.trial.onsetT, row.trial.hitT !== null)).toBeNull();
  });

  it('gives reaction times a hand can have: at least 172 ms, median 232 ms', () => {
    const reactions = first.flick.map(reaction);
    expect(Math.min(...reactions)).toBeCloseTo(172.0, 0);
    expect(median(reactions)!).toBeCloseTo(231.9, 0);
    expect(reactions.every((ms) => ms >= 120)).toBe(true);
    // The ten attempts that had been pinned at −25…−19 ms are launches like the others now.
    const pinned = first.flick.filter((row) => row.trial.discarded !== null && row.trial.reactionMs! <= -19).map(reaction);
    expect(pinned).toHaveLength(10);
    expect(Math.min(...pinned)).toBeGreaterThan(180);
    expect(Math.max(...pinned) - Math.min(...pinned)).toBeGreaterThan(150);
    expect(new Set(pinned.map((ms) => Math.round(ms))).size).toBeGreaterThanOrEqual(8);
  });

  it('piles reaction times up at no limit of the search', () => {
    const rows = [...first.warmup, ...first.flick, ...first.turns];
    expect(rows.filter((row) => row.launch!.sinceArm)).toHaveLength(0);
    // The launch lies before the anchor it was searched from, and after the target.
    for (const row of rows) {
      expect(row.launch!.t).toBeLessThan(row.launch!.anchorT - 5);
      expect(row.launch!.t).toBeGreaterThan(row.trial.onsetT + TASKS.MIN_REACTION_MS + 20);
    }
    expect(new Set(first.flick.map((row) => Math.round(reaction(row)))).size).toBeGreaterThanOrEqual(36);
  });

  it('shows why an attempt had been thrown out: the time from the target to the shot was like that of its repeat', () => {
    // Attempt 10.0 was discarded with a "reaction" of −24.9 ms; it took 616 ms in all, its repeat 716 ms.
    const thrown = first.flick.find((row) => row.trial.planIndex === 10 && row.trial.attempt === 0)!;
    const repeat = first.flick.find((row) => row.trial.planIndex === 10 && row.trial.attempt === 1)!;
    expect(thrown.trial.reactionMs!).toBeCloseTo(-24.9, 1);
    expect(reaction(thrown)).toBeCloseTo(233.6, 0);
    expect(reaction(repeat)).toBeCloseTo(229.1, 0);
  });
});

describe('the second real block, recorded with the launch rule', () => {
  it('finds the same launches again from the raw mouse reports', () => {
    expect(second.record.movementStartRule).toBe(2);
    for (const row of [...second.warmup, ...second.flick, ...second.turns]) {
      expect(row.launch).toEqual(row.trial.launch);
      expect(row.launch!.t).toBe(row.trial.movementStartT);
    }
  });

  it('discarded nothing, and its reaction times lie between 207 and 283 ms', () => {
    const summary = summarizeBlock(second.record);
    expect(summary.discards.discarded).toBe(0);
    expect(summary.warmup.discarded).toBe(0);
    const reactions = second.flick.map(reaction);
    expect(Math.min(...reactions)).toBeCloseTo(207.0, 0);
    expect(Math.max(...reactions)).toBeCloseTo(282.6, 0);
    expect(median(reactions)!).toBeGreaterThan(225);
    expect(median(reactions)!).toBeLessThan(240);
    expect(second.record.validity).toEqual({ suspect: false, reasons: [], canGoFaster: false });
  });

  it('counts the trials in which the hand was still moving when the target appeared', () => {
    const summary = summarizeBlock(second.record);
    expect(summary.flick.noisy).toBe(6);
    expect(summary.flick.noisyFraction).toBeCloseTo(6 / 36, 9);
  });

  it('launches a turn to the left about 400 ms later than one to the right: the mouse is lifted first', () => {
    const launchMs = (side: 1 | -1): number[] => second.turns.filter((row) => row.trial.side === side).map(reaction);
    expect(Math.min(...launchMs(-1))).toBeGreaterThan(680);
    expect(Math.max(...launchMs(-1))).toBeLessThan(800);
    expect(Math.min(...launchMs(1))).toBeGreaterThan(366);
    expect(Math.max(...launchMs(1))).toBeLessThan(386);
  });
});

describe('tremor of a real hand', () => {
  it('is typically one count per window while waiting for the target', () => {
    for (const block of [first, second]) {
      const perWindow = block.flick.map((row) => row.launch!.noise * row.launch!.windowMs);
      expect(median(perWindow)!).toBeGreaterThan(0);
      expect(median(perWindow)!).toBeLessThan(1.5);
      // In some waits the hand is still on its way: tens of counts per window.
      expect(Math.max(...perWindow)).toBeGreaterThan(20);
    }
  });
});

describe('tracking in the real blocks', () => {
  it('collects most of its error in the first 400 ms after a reversal, which is half of the time', () => {
    const one = reversalShare(first.record.tracking, 400);
    const two = reversalShare(second.record.tracking, 400);
    expect(one.timeShare).toBeCloseTo(0.514, 2);
    expect(one.errorShare).toBeCloseTo(0.665, 2);
    expect(two.timeShare).toBeCloseTo(0.491, 2);
    expect(two.errorShare).toBeCloseTo(0.608, 2);
    // Inside that window the error is 2.4–2.8°, outside it 1.5°.
    expect(one.meanErrorInsideDeg).toBeCloseTo(2.84, 1);
    expect(two.meanErrorInsideDeg).toBeCloseTo(2.39, 1);
    expect(one.meanErrorOutsideDeg).toBeCloseTo(1.51, 1);
    expect(two.meanErrorOutsideDeg).toBeCloseTo(1.49, 1);
  });

  it('agrees with the error the task measured while the round was played', () => {
    for (const block of [first, second]) {
      for (const round of block.record.tracking) {
        const share = reversalShare([round], 400);
        expect(share.meanErrorDeg).toBeCloseTo(round.meanErrorDeg!, 3);
      }
    }
  });
});
