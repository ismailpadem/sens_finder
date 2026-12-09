import { describe, expect, it } from 'vitest';
import { SCENE } from '../config';
import { colorDistance, labOf, pickTargetColor } from './targetColor';

const [ORANGE, MAGENTA, YELLOW] = SCENE.TARGET_COLORS;

describe('colour distance', () => {
  it('follows CIE L*a*b*', () => {
    const white = labOf(0xffffff);
    expect(white[0]).toBeCloseTo(100, 1);
    expect(white[1]).toBeCloseTo(0, 1);
    expect(white[2]).toBeCloseTo(0, 1);
    expect(labOf(0x000000)[0]).toBeCloseTo(0, 5);
    const red = labOf(0xff0000);
    expect(red[0]).toBeCloseTo(53.24, 1);
    expect(red[1]).toBeCloseTo(80.09, 1);
    expect(red[2]).toBeCloseTo(67.2, 1);
    expect(colorDistance(0x000000, 0xffffff)).toBeCloseTo(100, 1);
    expect(colorDistance(0x3366cc, 0x3366cc)).toBe(0);
    expect(colorDistance(0x00ff00, 0xff00ff)).toBeCloseTo(colorDistance(0xff00ff, 0x00ff00), 9);
  });
});

describe('target colour', () => {
  it('stays orange for a crosshair that is far from orange', () => {
    for (const crosshair of ['#00ff00', '#00ffff', '#ff00ff', '#0000ff']) expect(pickTargetColor(crosshair)).toBe(ORANGE);
  });

  it('moves away from a yellow crosshair, which is hard to see on orange', () => {
    expect(colorDistance(0xffff00, ORANGE)).toBeLessThan(SCENE.TARGET_COLOR_MIN_DISTANCE);
    expect(pickTargetColor('#ffff00')).toBe(MAGENTA);
    expect(pickTargetColor('#FAFF00')).toBe(MAGENTA);
  });

  it('moves away from a red or an orange crosshair', () => {
    expect(pickTargetColor('#ff0000')).toBe(MAGENTA);
    expect(pickTargetColor('#ff6a1f')).toBe(MAGENTA);
  });

  it('takes the candidate furthest from the crosshair when none is far enough', () => {
    // White is about equally far from all three; orange is the furthest by a little.
    expect(pickTargetColor('#ffffff')).toBe(ORANGE);
    // A pink crosshair is nearest to magenta and furthest from yellow.
    expect(pickTargetColor('#ff4fc8')).toBe(YELLOW);
  });

  it('never gives a target the crosshair cannot be told from', () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const crosshair = (r << 16) | (g << 8) | b;
          const target = pickTargetColor(`#${crosshair.toString(16).padStart(6, '0')}`);
          expect(colorDistance(crosshair, target), crosshair.toString(16)).toBeGreaterThan(50);
        }
      }
    }
  });

  it('falls back to orange when the colour cannot be read', () => {
    expect(pickTargetColor('yellow')).toBe(ORANGE);
    expect(pickTargetColor('')).toBe(ORANGE);
  });
});
