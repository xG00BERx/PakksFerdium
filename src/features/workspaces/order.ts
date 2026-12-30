interface HasId {
  id: string | null;
}

/**
 * Sort workspaces by the user's saved order. Workspaces that are not in it
 * (new ones, or all of them before the first drag) follow in their own order.
 */
export function sortWorkspaces<T extends HasId>(
  workspaces: readonly T[],
  savedOrder: unknown,
): T[] {
  const order: unknown[] = Array.isArray(savedOrder) ? savedOrder : [];
  const position = new Map(order.map((id, index) => [id, index]));
  const rank = ({ id }: T) => position.get(id) ?? order.length;
  return [...workspaces].sort((a, b) => rank(a) - rank(b));
}

/** A copy of the list with one item moved to a new index. */
export function moveItem<T>(
  list: readonly T[],
  oldIndex: number,
  newIndex: number,
): T[] {
  const next = [...list];
  next.splice(newIndex, 0, ...next.splice(oldIndex, 1));
  return next;
}

/**
 * Move an item within the visible part of a list. Items that are not visible
 * (workspaces open in their own window) keep their place in the full list.
 */
export function moveVisibleItem<T>(
  list: readonly T[],
  isVisible: (item: T) => boolean,
  oldIndex: number,
  newIndex: number,
): T[] {
  const visible = moveItem(
    list.filter(item => isVisible(item)),
    oldIndex,
    newIndex,
  );
  return list.map(item => (isVisible(item) ? visible.shift()! : item));
}
