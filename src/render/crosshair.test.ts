import { describe, expect, it } from 'vitest';
import { crosshairRects } from './crosshair';

const shape = { length: 7, gap: 3, thickness: 2, dot: false };

describe('crosshairRects', () => {
  it('draws four arms around the centre at the reference height', () => {
    const rects = crosshairRects(shape, 1080);
    expect(rects).toEqual([
      { x: 4, y: -1, width: 7, height: 2 }, // right: starts gap pixels beyond the 2-pixel centre block
      { x: -11, y: -1, width: 7, height: 2 }, // left
      { x: -1, y: 4, width: 2, height: 7 }, // up
      { x: -1, y: -11, width: 2, height: 7 }, // down
    ]);
  });

  it('is symmetric about the centre with an even thickness', () => {
    const [right, left, up, down] = crosshairRects(shape, 1080);
    expect(right!.x).toBe(-(left!.x + left!.width));
    expect(up!.y).toBe(-(down!.y + down!.height));
  });

  it('scales with the height of the drawing buffer and stays on whole pixels', () => {
    const rects = crosshairRects(shape, 960);
    expect(rects[0]).toEqual({ x: 4, y: -1, width: 6, height: 2 });
    for (const r of crosshairRects({ length: 7.3, gap: 2.6, thickness: 1.4, dot: true }, 1440)) {
      for (const v of [r.x, r.y, r.width, r.height]) expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('never gets thinner than one pixel', () => {
    const rects = crosshairRects({ ...shape, thickness: 1 }, 480);
    expect(rects[0]!.height).toBe(1);
  });

  it('adds a centre dot when asked, and draws only the dot when the arms have no length', () => {
    expect(crosshairRects({ ...shape, dot: true }, 1080)).toHaveLength(5);
    expect(crosshairRects({ ...shape, dot: true }, 1080)[4]).toEqual({ x: -1, y: -1, width: 2, height: 2 });
    expect(crosshairRects({ ...shape, length: 0, dot: true }, 1080)).toEqual([{ x: -1, y: -1, width: 2, height: 2 }]);
    expect(crosshairRects({ ...shape, length: 0 }, 1080)).toEqual([]);
  });
});
