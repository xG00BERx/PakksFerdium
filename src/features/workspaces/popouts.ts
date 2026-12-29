import { KEEP_WS_LOADED_USID } from '../../config';

/** Window names that mark a workspace pop-out (followed by the workspace id). */
export const POPOUT_FRAME_PREFIX = 'workspace-popout:';

/** Main process -> main window: something happened to a pop-out window. */
export const POPOUT_EVENT = 'workspace-popout:event';

/** Main window -> main process: close / raise a pop-out window. */
export const POPOUT_CLOSE = 'workspace-popout:close';
export const POPOUT_FOCUS = 'workspace-popout:focus';

export interface PopoutEvent {
  id: string;
  /**
   * - `focus` / `blur`: the pop-out window got or lost focus
   * - `main-focus`: the main window got focus (`id` is empty)
   * - `dock`: put the workspace back into the main window
   * - `drag-over` / `drag-out`: the pop-out window is being dragged over (or
   *   away from) the main window's tabs
   */
  // eslint-disable-next-line sonar/max-union-size
  type: 'focus' | 'blur' | 'main-focus' | 'dock' | 'drag-over' | 'drag-out';
}

/** A popped-out workspace, as saved in the app setting `workspacePopouts`. */
export interface SavedPopout {
  id: string;
  activeServiceId?: string;
}

interface WorkspaceLike {
  id: string | null;
  services: readonly string[];
}

/** The saved pop-outs, minus anything malformed or listed twice. */
export function sanitizePopouts(value: unknown): SavedPopout[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<unknown>();
  const result: SavedPopout[] = [];
  for (const entry of value) {
    const id = entry?.id;
    if (id !== undefined && id !== null && id !== '' && !seen.has(id)) {
      seen.add(id);
      result.push({ id, activeServiceId: entry.activeServiceId });
    }
  }
  return result;
}

/**
 * Which services each pop-out shows. A service has a single page, so when two
 * popped-out workspaces share one, the workspace popped out first keeps it.
 */
export function assignServices(
  popouts: readonly SavedPopout[],
  workspaces: readonly WorkspaceLike[],
): Map<string, string[]> {
  const taken = new Set<string>([KEEP_WS_LOADED_USID]);
  const result = new Map<string, string[]>();
  for (const { id } of popouts) {
    const workspace = workspaces.find(candidate => candidate.id === id);
    if (workspace) {
      const own = workspace.services.filter(service => !taken.has(service));
      for (const service of own) taken.add(service);
      result.set(id, own);
    }
  }
  return result;
}

/**
 * The tab to select once a tab leaves the strip: the one after it, else the
 * one before it, like a browser.
 */
export function neighbourOf<T>(tabs: readonly T[], leaving: T): T | undefined {
  const index = tabs.indexOf(leaving);
  return index === -1 ? undefined : (tabs[index + 1] ?? tabs[index - 1]);
}

/** Where a tab dropped at `x` lands between tabs with these centers. */
export function dropIndex(centers: readonly number[], x: number): number {
  const index = centers.findIndex(center => x < center);
  return index === -1 ? centers.length : index;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Height of the area at the top of the main window that takes tabs back. */
export const DOCK_ZONE_HEIGHT = 56;

/** Is the cursor over the main window's tabs? */
export function isInDockZone(
  cursor: { x: number; y: number },
  mainWindow: Rect,
): boolean {
  return (
    cursor.x >= mainWindow.x &&
    cursor.x < mainWindow.x + mainWindow.width &&
    cursor.y >= mainWindow.y &&
    cursor.y < mainWindow.y + DOCK_ZONE_HEIGHT
  );
}
