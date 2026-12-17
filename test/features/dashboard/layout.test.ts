import {
  DASHBOARD_GRID,
  DASHBOARD_MIN_CELLS,
  autoArrange,
  moveRect,
  resizeRect,
  sanitizeTile,
} from '../../../src/features/dashboard/layout';

const MIN = DASHBOARD_MIN_CELLS / DASHBOARD_GRID;

describe('dashboard layout', () => {
  describe('autoArrange', () => {
    it('returns nothing for no services', () => {
      expect(autoArrange([])).toEqual({});
    });

    it('fills the area with one service', () => {
      expect(autoArrange(['a'])).toEqual({ a: { x: 0, y: 0, w: 1, h: 1 } });
    });

    it('puts four services in a 2x2 grid', () => {
      const layout = autoArrange(['a', 'b', 'c', 'd']);
      expect(layout.a).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
      expect(layout.b).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
      expect(layout.c).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
      expect(layout.d).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    });

    it('stretches the last row to use the full width', () => {
      const layout = autoArrange(['a', 'b', 'c']);
      expect(layout.c).toEqual({ x: 0, y: 0.5, w: 1, h: 0.5 });
    });
  });

  describe('moveRect', () => {
    const start = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };

    it('moves and snaps to the grid', () => {
      const moved = moveRect(start, 0.101, 0);
      expect(moved.x * DASHBOARD_GRID).toBeCloseTo(
        Math.round(moved.x * DASHBOARD_GRID),
      );
      expect(moved.w).toBe(0.5);
    });

    it('keeps the tile inside the area', () => {
      expect(moveRect(start, 5, 5)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
      expect(moveRect(start, -5, -5)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    });
  });

  describe('resizeRect', () => {
    const start = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };

    it('grows from the bottom-right corner', () => {
      expect(resizeRect(start, 'se', 0.25, 0.25)).toEqual({
        x: 0.25,
        y: 0.25,
        w: 0.75,
        h: 0.75,
      });
    });

    it('keeps the opposite edge fixed when resizing from the top-left', () => {
      const next = resizeRect(start, 'nw', -0.25, -0.25);
      expect(next).toEqual({ x: 0, y: 0, w: 0.75, h: 0.75 });
    });

    it('never shrinks below the minimum size', () => {
      const next = resizeRect(start, 'se', -1, -1);
      expect(next.w).toBeCloseTo(MIN);
      expect(next.h).toBeCloseTo(MIN);
      const fromLeft = resizeRect(start, 'w', 1, 0);
      expect(fromLeft.w).toBeCloseTo(MIN);
      expect(fromLeft.x + fromLeft.w).toBeCloseTo(0.75);
    });

    it('never grows past the area', () => {
      expect(resizeRect(start, 'e', 5, 0).w).toBe(0.75);
      expect(resizeRect(start, 'n', 0, -5).y).toBe(0);
    });
  });

  describe('sanitizeTile', () => {
    it('rejects malformed values', () => {
      expect(sanitizeTile(null)).toBeUndefined();
      expect(sanitizeTile({ x: 'a', y: 0, w: 1, h: 1 })).toBeUndefined();
    });

    it('clamps tiles back into the area', () => {
      expect(sanitizeTile({ x: 0.9, y: -1, w: 0.5, h: 3 })).toEqual({
        x: 0.5,
        y: 0,
        w: 0.5,
        h: 1,
        hidden: false,
      });
    });
  });
});
