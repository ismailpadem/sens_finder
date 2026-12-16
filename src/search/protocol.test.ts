import { describe, expect, it } from 'vitest';
import { SEARCH } from '../config';
import { cmPer360 } from '../core/math';
import { Rng } from '../tasks/rng';
import { candidate, openingOrder, openingPair, planClosing, planOpening, sensLimits } from './protocol';

const MINE = { dpi: 1600, mYaw: 0.022 };
const WIDE = { dpi: 800, mYaw: 0.022 };
const close = (value: number, wanted: number): void => expect(value).toBeCloseTo(wanted, 3);
/** The two neighbours of an opening (blocks 2 and 4), in the order they are played. */
const neighboursOf = (opening: readonly number[]): [number, number] => [opening[1]!, opening[3]!];
/** The two chosen values of a closing plan (blocks 5 and 6), lower value first: their order of play is random. */
const pair = (closing: readonly number[]): [number, number] => {
  const sorted = closing.slice(0, 2).sort((a, b) => a - b);
  return [sorted[0]!, sorted[1]!];
};
/** A closing plan is the two chosen values, then S0. */
const framed = (closing: readonly number[], s0: number): void => {
  expect(closing).toHaveLength(3);
  expect(closing[2]).toBe(s0);
};
/** An opening is S0, a neighbour, S0, the other neighbour. */
const opened = (opening: readonly number[], s0: number): void => {
  expect(opening).toHaveLength(4);
  expect(opening[0]).toBe(s0);
  expect(opening[2]).toBe(s0);
  expect(opening[1]).not.toBe(s0);
  expect(opening[3]).not.toBe(s0);
};

describe('limits', () => {
  it('are 15 and 100 cm/360 at the profile DPI', () => {
    const [low, high] = sensLimits(MINE);
    expect(cmPer360(MINE.dpi, low, MINE.mYaw)).toBeCloseTo(100, 9);
    expect(cmPer360(MINE.dpi, high, MINE.mYaw)).toBeCloseTo(15, 9);
    expect(low).toBeCloseTo(0.2598, 4);
    expect(high).toBeCloseTo(1.7318, 4);
  });
});

describe('a candidate', () => {
  const limits = sensLimits(WIDE);

  it('is rounded to three decimals and held within the limits', () => {
    expect(candidate(1.23456, [], limits)).toBe(1.235);
    expect(candidate(0.1, [], limits)).toBe(0.52);
    expect(candidate(9, [], limits)).toBe(3.464);
  });

  it('closer than 3% to a value of the session is moved by 10%, away from that value', () => {
    expect(candidate(1.02, [1], limits)).toBe(1.122);
    expect(candidate(0.98, [1], limits)).toBe(0.891);
    expect(candidate(1, [1], limits)).toBe(1.1);
    // 3% apart is far enough.
    expect(candidate(1.031, [1], limits)).toBe(1.031);
  });

  it('is moved the other way when the first way is taken or stopped by a limit', () => {
    expect(candidate(1.02, [1, 1.12], limits)).toBe(0.927);
    // At the upper limit there is no room above.
    expect(candidate(4, [3.464], limits)).toBe(3.149);
  });
});

describe('first session', () => {
  it('opens with S0, a neighbour at ×1.35 or ÷1.35, S0 again and the other neighbour, in random order', () => {
    expect(SEARCH.NEIGHBOUR_ORDERS).toEqual([1, 3]);
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const opening = planOpening(1.25, null, WIDE, new Rng(seed));
      opened(opening, 1.25);
      expect(neighboursOf(opening).sort()).toEqual([0.926, 1.688]);
      orders.add(neighboursOf(opening).join());
    }
    expect(orders.size).toBe(2);
  });

  it('closes around the best of S0 and its two neighbours, S0 counted with both its blocks', () => {
    const opening = [1.25, 1.688, 1.25, 0.926];
    // S0 was best: ×1.16 and ÷1.16.
    let closing = planClosing(1.25, null, opening, [1.05, 1, 1.05, 0.95], WIDE, new Rng(1));
    let [low, high] = pair(closing);
    close(high, 1.25 * 1.16);
    close(low, 1.25 / 1.16);
    framed(closing, 1.25);
    // The upper neighbour was best: ×1.82 and ×1.16.
    closing = planClosing(1.25, null, opening, [1, 1.05, 1, 0.95], WIDE, new Rng(1));
    [low, high] = pair(closing);
    close(high, 1.25 * 1.82);
    close(low, 1.25 * 1.16);
    // The lower neighbour was best: ÷1.82 and ÷1.16; it does not matter in which order the neighbours were played.
    closing = planClosing(1.25, null, [1.25, 0.926, 1.25, 1.688], [1, 1.05, 1, 0.95], WIDE, new Rng(1));
    [low, high] = pair(closing);
    close(low, 1.25 / 1.82);
    close(high, 1.25 / 1.16);
    framed(closing, 1.25);
    // S0 counts with the geometric mean of its two blocks: √(1.1 × 0.94) = 1.017 is beaten by the upper neighbour's 1.02 …
    [low, high] = pair(planClosing(1.25, null, opening, [1.1, 1.02, 0.94, 0.9], WIDE, new Rng(1)));
    close(high, 1.25 * 1.82);
    // … and with only one of them scored, by that one.
    [low, high] = pair(planClosing(1.25, null, opening, [1.1, 1.02, null, 0.9], WIDE, new Rng(1)));
    close(high, 1.25 * 1.16);
    close(low, 1.25 / 1.16);
  });

  it('plays the two chosen values in random order, then S0', () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const closing = planClosing(1.25, null, [1.25, 1.688, 1.25, 0.926], [1, 1.05, 1, 0.95], WIDE, new Rng(seed));
      framed(closing, 1.25);
      // The two values are the same whichever comes first.
      expect(pair(closing)).toEqual([1.45, 2.275]);
      orders.add(closing.slice(0, 2).join());
    }
    expect(orders.size).toBe(2);
  });

  it('stays with S0 when the first blocks could not be scored', () => {
    const opening = [1.25, 1.688, 1.25, 0.926];
    const closing = planClosing(1.25, null, opening, [null, null, null, null], WIDE, new Rng(1));
    const [low, high] = pair(closing);
    close(high, 1.25 * 1.16);
    close(low, 1.25 / 1.16);
    // One scored neighbour beats an unscored S0.
    close(pair(planClosing(1.25, null, opening, [null, 0.9, null, null], WIDE, new Rng(1)))[1], 1.25 * 1.82);
  });

  it('keeps every candidate within 15–100 cm/360 and apart from the others', () => {
    // 0.3 at 1600 DPI is 86.6 cm/360: ÷1.35 would be 117 cm/360 and is held at 100.
    const opening = planOpening(0.3, null, MINE, new Rng(1));
    expect(neighboursOf(opening).sort()).toEqual([0.26, 0.405]);
    const closing = planClosing(0.3, null, opening, opening.map((s) => (s === 0.26 ? 1.1 : 1)), MINE, new Rng(1));
    for (const value of closing.slice(0, 2)) {
      expect(value).toBeGreaterThanOrEqual(0.26);
      expect(cmPer360(MINE.dpi, value, MINE.mYaw)).toBeLessThanOrEqual(100.1);
    }
    const all = [0.3, ...neighboursOf(opening), ...closing.slice(0, 2)];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) expect(Math.abs(all[i]! / all[j]! - 1)).toBeGreaterThanOrEqual(SEARCH.MIN_SEPARATION - 1e-9);
    }
  });

  it('for the profile of 9 December: 0.45 at 1600 DPI', () => {
    const opening = planOpening(0.45, null, MINE, new Rng(3));
    expect(neighboursOf(opening).sort()).toEqual([0.333, 0.608]);
    const same = planClosing(0.45, null, opening, [1, 1, 1, 1], MINE, new Rng(3));
    expect(pair(same)).toEqual([0.388, 0.522]);
    framed(same, 0.45);
    const lower = planClosing(0.45, null, opening, opening.map((s) => (s === 0.333 ? 1.1 : 1)), MINE, new Rng(3));
    // ÷1.82 would be 0.247 (105 cm/360): held at 100 cm/360.
    expect(pair(lower)).toEqual([0.26, 0.388]);
    framed(lower, 0.45);
  });
});

describe('the order of the opening pair', () => {
  it('reverses the order of the last session, and is drawn when there is none; the draw is made either way', () => {
    expect(openingOrder(0.264, 0.482)).toBe('down');
    expect(openingOrder(0.48, 0.263)).toBe('up');
    for (let seed = 0; seed < 20; seed++) {
      const free = new Rng(seed);
      const drawn = planOpening(1.25, null, WIDE, free);
      const afterDown = new Rng(seed);
      expect(planOpening(1.25, null, WIDE, afterDown, 'down')).toEqual([1.25, 1.688, 1.25, 0.926]);
      const afterUp = new Rng(seed);
      expect(planOpening(1.25, null, WIDE, afterUp, 'up')).toEqual([1.25, 0.926, 1.25, 1.688]);
      // What the generator gives next does not depend on the rule.
      const next = free.next();
      expect(afterDown.next()).toBe(next);
      expect(afterUp.next()).toBe(next);
      expect(neighboursOf(drawn).sort()).toEqual([0.926, 1.688]);
      // The pair alone, in the order it is played.
      expect(openingPair(1.25, null, WIDE, new Rng(seed), 'down')).toEqual([1.688, 0.926]);
    }
    // Around T in a later session just the same.
    expect(planOpening(1.25, 1.6, WIDE, new Rng(2), 'down')).toEqual([1.25, 2.16, 1.25, 1.185]);
    expect(planOpening(1.25, 1.6, WIDE, new Rng(2), 'up')).toEqual([1.25, 1.185, 1.25, 2.16]);
  });
});

describe('later sessions', () => {
  it('open with S0 and the neighbours of T, S0 between them', () => {
    const opening = planOpening(1.25, 1.6, WIDE, new Rng(2));
    opened(opening, 1.25);
    expect(neighboursOf(opening).sort()).toEqual([1.185, 2.16]);
  });

  it('close with T and the geometric mean of T and its better neighbour, in random order', () => {
    const opening = [1.25, 2.16, 1.25, 1.185];
    let closing = planClosing(1.25, 1.6, opening, [1, 1.04, 1, 1.01], WIDE, new Rng(1));
    let [low, high] = pair(closing);
    expect(low).toBe(1.6);
    close(high, Math.sqrt(1.6 * 2.16));
    framed(closing, 1.25);
    closing = planClosing(1.25, 1.6, opening, [1, 1.01, 1, 1.04], WIDE, new Rng(1));
    [low, high] = pair(closing);
    expect(high).toBe(1.6);
    close(low, Math.sqrt(1.6 * 1.185));
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed++) orders.add(planClosing(1.25, 1.6, opening, [1, 1.04, 1, 1.01], WIDE, new Rng(seed)).slice(0, 2).join());
    expect(orders.size).toBe(2);
  });

  it('never test a value twice, except S0: T equal to S0 is moved by 10%', () => {
    const opening = planOpening(1.25, 1.25, WIDE, new Rng(2));
    expect(neighboursOf(opening).sort()).toEqual([0.926, 1.688]);
    const closing = planClosing(1.25, 1.25, opening, [1, 1.04, 1, 1.01], WIDE, new Rng(2));
    // T is the value that gives way, whichever of the two is played first.
    expect(closing.slice(0, 2)).toContain(1.375);
    framed(closing, 1.25);
    const all = [1.25, ...neighboursOf(opening), closing[0]!, closing[1]!];
    expect(new Set(all).size).toBe(5);
    // A neighbour of T that falls on S0 is moved as well: T = S0 × 1.35.
    const shifted = planOpening(1.25, 1.6875, WIDE, new Rng(2));
    expect(neighboursOf(shifted).sort()).toEqual([1.375, 2.278]);
  });

  it('move towards the end of the range when T is that end', () => {
    // The first session ended with "extend upwards": T is its highest value, 1.25 × 1.82.
    const opening = planOpening(1.25, 2.275, WIDE, new Rng(5));
    expect(Math.max(...opening)).toBeCloseTo(2.275 * 1.35, 2);
    // And stops at 15 cm/360.
    const top = planOpening(1.25, 3.3, WIDE, new Rng(5));
    expect(Math.max(...top)).toBe(3.464);
  });
});
