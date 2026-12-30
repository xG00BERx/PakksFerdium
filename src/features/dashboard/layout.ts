import { action, makeObservable, observable } from 'mobx';

/**
 * A tile rectangle, stored as fractions (0..1) of the services area so the
 * dashboard scales with the window.
 */
export interface DashboardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardTileLayout extends DashboardRect {
  hidden?: boolean;
}

export type DashboardLayout = Record<string, DashboardTileLayout>;

/** Tiles snap to a grid of this many cells in each direction. */
export const DASHBOARD_GRID = 48;

/** Smallest tile size, in grid cells. */
export const DASHBOARD_MIN_CELLS = 4;

/** Height of the tile title bar in pixels (keep in sync with dashboard.scss). */
export const DASHBOARD_HEADER_HEIGHT = 26;

export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const snap = (value: number): number =>
  Math.round(value * DASHBOARD_GRID) / DASHBOARD_GRID;

const MIN = DASHBOARD_MIN_CELLS / DASHBOARD_GRID;

/** Move a rect by a delta (fractions), keeping it inside the area. */
export function moveRect(
  start: DashboardRect,
  dx: number,
  dy: number,
): DashboardRect {
  return {
    ...start,
    x: clamp(snap(start.x + dx), 0, 1 - start.w),
    y: clamp(snap(start.y + dy), 0, 1 - start.h),
  };
}

/** Resize a rect from the given edge(s) by a delta (fractions). */
export function resizeRect(
  start: DashboardRect,
  direction: ResizeDirection,
  dx: number,
  dy: number,
): DashboardRect {
  let { x, y, w, h } = start;
  const right = start.x + start.w;
  const bottom = start.y + start.h;

  if (direction.includes('e')) {
    w = clamp(snap(right + dx), start.x + MIN, 1) - start.x;
  }
  if (direction.includes('s')) {
    h = clamp(snap(bottom + dy), start.y + MIN, 1) - start.y;
  }
  if (direction.includes('w')) {
    x = clamp(snap(start.x + dx), 0, right - MIN);
    w = right - x;
  }
  if (direction.includes('n')) {
    y = clamp(snap(start.y + dy), 0, bottom - MIN);
    h = bottom - y;
  }

  return { x, y, w, h };
}

/**
 * Tile the given services in an even grid. The last row stretches its tiles
 * so the whole area is used.
 */
export function autoArrange(serviceIds: string[]): DashboardLayout {
  const layout: DashboardLayout = {};
  const count = serviceIds.length;
  if (count === 0) {
    return layout;
  }

  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);

  for (const [index, id] of serviceIds.entries()) {
    const row = Math.floor(index / columns);
    const inLastRow = row === rows - 1;
    const columnsInRow = inLastRow ? count - row * columns : columns;
    const column = index - row * columns;
    layout[id] = {
      x: column / columnsInRow,
      y: row / rows,
      w: 1 / columnsInRow,
      h: 1 / rows,
    };
  }

  return layout;
}

/** Make sure a stored value is a usable rect, or return undefined. */
export function sanitizeTile(value: unknown): DashboardTileLayout | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const { x, y, w, h, hidden } = value as Record<string, unknown>;
  if (![x, y, w, h].every(n => typeof n === 'number' && Number.isFinite(n))) {
    return undefined;
  }
  const width = clamp(w as number, MIN, 1);
  const height = clamp(h as number, MIN, 1);
  return {
    x: clamp(x as number, 0, 1 - width),
    y: clamp(y as number, 0, 1 - height),
    w: width,
    h: height,
    hidden: hidden === true,
  };
}

const MAIN_WINDOW = 'main';

/**
 * Transient UI state for the dashboard (not persisted): the tile being
 * dragged or resized, and the tile temporarily maximized in each window.
 */
class DashboardUIState {
  @observable draftId: string | null = null;

  @observable draftRect: DashboardRect | null = null;

  /** Maximized service by window: a popped-out workspace's id, or the main one. */
  private maximized = observable.map<string, string>();

  constructor() {
    makeObservable(this);
  }

  @action setDraft(id: string | null, rect: DashboardRect | null = null) {
    this.draftId = id;
    this.draftRect = rect;
  }

  maximizedId(windowKey = MAIN_WINDOW): string | undefined {
    return this.maximized.get(windowKey);
  }

  isMaximized(id: string, windowKey = MAIN_WINDOW): boolean {
    return this.maximizedId(windowKey) === id;
  }

  @action toggleMaximized(id: string, windowKey = MAIN_WINDOW) {
    if (this.isMaximized(id, windowKey)) {
      this.maximized.delete(windowKey);
    } else {
      this.maximized.set(windowKey, id);
    }
  }

  @action clearMaximized(windowKey = MAIN_WINDOW) {
    this.maximized.delete(windowKey);
  }

  @action clearAllMaximized() {
    this.maximized.clear();
  }
}

export const dashboardUIState = new DashboardUIState();
