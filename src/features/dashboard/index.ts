import { toJS } from 'mobx';
import type { Actions } from '../../actions/lib/actions';
import type Service from '../../models/Service';
import { workspaceStore } from '../workspaces';
import {
  type DashboardLayout,
  type DashboardRect,
  type DashboardTileLayout,
  autoArrange,
  dashboardUIState,
  sanitizeTile,
} from './layout';

export * from './layout';

interface SettingsLike {
  settings: { app: Record<string, any> };
  /** Set for a workspace in its own window; the main window has none. */
  layoutKey?: string;
}

export type DashboardStores = SettingsLike & {
  services: { allDisplayed: Service[] };
};

type Stores = DashboardStores;

export const isDashboardModeActive = (stores: SettingsLike) =>
  Boolean(stores.settings.app.dashboardMode);

const ALL_SERVICES_KEY = '__all__';

/** Each workspace (and "All services") keeps its own layout. */
export const currentLayoutKey = (stores: SettingsLike): string =>
  stores.layoutKey ?? workspaceStore.activeWorkspace?.id ?? ALL_SERVICES_KEY;

function getAllLayouts(stores: SettingsLike): Record<string, unknown> {
  const layouts = toJS(stores.settings.app.dashboardLayouts);
  return layouts && typeof layouts === 'object' ? layouts : {};
}

/** The stored layout for the active workspace, minus anything malformed. */
export function getStoredLayout(stores: SettingsLike): DashboardLayout {
  const key = currentLayoutKey(stores);
  const all = getAllLayouts(stores);
  // Layouts saved before per-workspace layouts existed belong to "All services".
  const raw =
    (all[key] as Record<string, unknown> | undefined) ??
    (key === ALL_SERVICES_KEY
      ? toJS(stores.settings.app.dashboardLayout)
      : {}) ??
    {};
  const layout: DashboardLayout = {};
  for (const [id, value] of Object.entries(raw)) {
    const tile = sanitizeTile(value);
    if (tile) {
      layout[id] = tile;
    }
  }
  return layout;
}

/** Services that belong on the dashboard right now (active workspace). */
export function getDashboardServices(stores: Stores): Service[] {
  return [...stores.services.allDisplayed]
    .filter(service => !service.isTodosService)
    .sort((a, b) => a.order - b.order);
}

/**
 * Where every displayed, non-hidden service sits. Services with no saved
 * position get a slot from an even grid.
 */
export function getEffectiveLayout(
  stores: Stores,
): Record<string, DashboardRect> {
  const stored = getStoredLayout(stores);
  const shown = getDashboardServices(stores).filter(
    service => !stored[service.id]?.hidden,
  );
  const fallback = autoArrange(shown.map(service => service.id));
  const result: Record<string, DashboardRect> = {};
  for (const service of shown) {
    const tile = stored[service.id];
    result[service.id] = tile
      ? { x: tile.x, y: tile.y, w: tile.w, h: tile.h }
      : fallback[service.id];
  }
  return result;
}

/** The rect to draw for a service, or null when it is not on the dashboard. */
export function getTileRect(
  stores: Stores,
  serviceId: string,
): DashboardRect | null {
  if (dashboardUIState.isMaximized(serviceId, stores.layoutKey)) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  if (dashboardUIState.draftId === serviceId && dashboardUIState.draftRect) {
    return dashboardUIState.draftRect;
  }
  return getEffectiveLayout(stores)[serviceId] ?? null;
}

function saveLayout(
  stores: SettingsLike,
  actions: Actions,
  layout: DashboardLayout,
) {
  actions.settings.update({
    type: 'app',
    data: {
      dashboardLayouts: {
        ...getAllLayouts(stores),
        [currentLayoutKey(stores)]: layout,
      },
    },
  });
}

export function saveTile(
  stores: Stores,
  actions: Actions,
  serviceId: string,
  patch: Partial<DashboardTileLayout>,
) {
  const stored = getStoredLayout(stores);
  const current: DashboardTileLayout = stored[serviceId] ??
    getEffectiveLayout(stores)[serviceId] ?? { x: 0, y: 0, w: 0.5, h: 0.5 };
  // Freeze every tile that is still using a fallback slot, so moving one
  // tile does not reshuffle the others.
  const effective = getEffectiveLayout(stores);
  const next: DashboardLayout = { ...stored };
  for (const [id, rect] of Object.entries(effective)) {
    if (!next[id]) {
      next[id] = { ...rect };
    }
  }
  next[serviceId] = { ...current, ...patch };
  saveLayout(stores, actions, next);
}

export function hideTile(stores: Stores, actions: Actions, serviceId: string) {
  if (dashboardUIState.isMaximized(serviceId, stores.layoutKey)) {
    dashboardUIState.clearMaximized(stores.layoutKey);
  }
  saveTile(stores, actions, serviceId, { hidden: true });
}

/** Put a hidden service back on the dashboard. Returns true if it was hidden. */
export function showTile(
  stores: Stores,
  actions: Actions,
  serviceId: string,
): boolean {
  const stored = getStoredLayout(stores);
  if (!stored[serviceId]?.hidden) {
    return false;
  }
  saveTile(stores, actions, serviceId, { hidden: false });
  return true;
}

/** Re-tile every shown service on the active workspace in an even grid. */
export function autoArrangeDashboard(stores: Stores, actions: Actions) {
  const stored = getStoredLayout(stores);
  const shownIds = getDashboardServices(stores)
    .filter(service => !stored[service.id]?.hidden)
    .map(service => service.id);
  dashboardUIState.clearMaximized(stores.layoutKey);
  saveLayout(stores, actions, { ...stored, ...autoArrange(shownIds) });
}

/** Show every service on the active workspace again, then re-tile. */
export function showAllTiles(stores: Stores, actions: Actions) {
  const stored = getStoredLayout(stores);
  const ids = getDashboardServices(stores).map(service => service.id);
  for (const id of ids) {
    if (stored[id]) {
      stored[id] = { ...stored[id], hidden: false };
    }
  }
  dashboardUIState.clearMaximized(stores.layoutKey);
  saveLayout(stores, actions, { ...stored, ...autoArrange(ids) });
}

export function setDashboardMode(actions: Actions, enabled: boolean) {
  dashboardUIState.clearAllMaximized();
  actions.settings.update({
    type: 'app',
    data: enabled
      ? { dashboardMode: true, splitMode: false }
      : { dashboardMode: false },
  });
}
