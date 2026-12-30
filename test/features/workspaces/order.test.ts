import {
  moveItem,
  moveVisibleItem,
  sortWorkspaces,
} from '../../../src/features/workspaces/order';

const list = (...ids: string[]) => ids.map(id => ({ id }));

describe('workspace order', () => {
  describe('sortWorkspaces', () => {
    it('keeps the original order when nothing is saved', () => {
      const workspaces = list('a', 'b', 'c');
      expect(sortWorkspaces(workspaces, [])).toEqual(workspaces);
      expect(sortWorkspaces(workspaces, null)).toEqual(workspaces);
    });

    it('applies the saved order without changing the input', () => {
      const workspaces = list('a', 'b', 'c');
      expect(sortWorkspaces(workspaces, ['c', 'a', 'b'])).toEqual(
        list('c', 'a', 'b'),
      );
      expect(workspaces).toEqual(list('a', 'b', 'c'));
    });

    it('puts new workspaces last and ignores deleted ones', () => {
      expect(
        sortWorkspaces(list('a', 'b', 'new1', 'new2'), ['b', 'gone', 'a']),
      ).toEqual(list('b', 'a', 'new1', 'new2'));
    });
  });

  describe('moveItem', () => {
    it('moves an item in either direction', () => {
      expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
      expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    });
  });

  describe('moveVisibleItem', () => {
    it('leaves hidden items where they are', () => {
      expect(
        moveVisibleItem(['a', 'hidden', 'b', 'c'], id => id !== 'hidden', 0, 2),
      ).toEqual(['b', 'hidden', 'c', 'a']);
    });
  });
});
