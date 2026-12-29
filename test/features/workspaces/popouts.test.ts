import { KEEP_WS_LOADED_USID } from '../../../src/config';
import {
  DOCK_ZONE_HEIGHT,
  assignServices,
  dropIndex,
  isInDockZone,
  neighbourOf,
  sanitizePopouts,
} from '../../../src/features/workspaces/popouts';

describe('workspace pop-outs', () => {
  it('drops malformed and repeated saved entries', () => {
    expect(sanitizePopouts('nonsense')).toEqual([]);
    expect(
      sanitizePopouts([
        { id: 'a', activeServiceId: '1' },
        null,
        {},
        { id: 'a' },
        { id: 'b' },
      ]),
    ).toEqual([
      { id: 'a', activeServiceId: '1' },
      { id: 'b', activeServiceId: undefined },
    ]);
  });

  it('gives a shared service to the workspace popped out first', () => {
    const workspaces = [
      { id: 'a', services: ['1', 'shared', KEEP_WS_LOADED_USID] },
      { id: 'b', services: ['shared', '2'] },
      { id: 'docked', services: ['3'] },
    ];
    const popouts = [{ id: 'b' }, { id: 'a' }, { id: 'deleted' }];
    expect([...assignServices(popouts, workspaces)]).toEqual([
      ['b', ['shared', '2']],
      ['a', ['1']],
    ]);
  });

  it('picks the next tab, else the previous one', () => {
    expect(neighbourOf(['a', 'b', 'c'], 'b')).toBe('c');
    expect(neighbourOf(['a', 'b', 'c'], 'c')).toBe('b');
    expect(neighbourOf(['a'], 'a')).toBeUndefined();
    expect(neighbourOf(['a'], 'x')).toBeUndefined();
  });

  it('finds where a dropped tab lands', () => {
    expect(dropIndex([50, 150], 10)).toBe(0);
    expect(dropIndex([50, 150], 100)).toBe(1);
    expect(dropIndex([50, 150], 500)).toBe(2);
    expect(dropIndex([], 5)).toBe(0);
  });

  it('only docks at the top of the main window', () => {
    // A monitor to the left of the primary one has negative coordinates.
    const main = { x: -1000, y: 20, width: 800, height: 600 };
    expect(isInDockZone({ x: -900, y: 30 }, main)).toBe(true);
    expect(isInDockZone({ x: -900, y: 20 + DOCK_ZONE_HEIGHT }, main)).toBe(
      false,
    );
    expect(isInDockZone({ x: -200, y: 30 }, main)).toBe(false);
    expect(isInDockZone({ x: -900, y: 10 }, main)).toBe(false);
  });
});
