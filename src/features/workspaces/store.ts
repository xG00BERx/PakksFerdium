import { ipcRenderer } from 'electron';
import {
  action,
  comparer,
  computed,
  makeObservable,
  observable,
  runInAction,
} from 'mobx';
import localStorage from 'mobx-localstorage';
import matchRoute from '../../helpers/routing-helpers';
import { createReactions } from '../../stores/lib/Reaction';
import { createActionBindings } from '../utils/ActionBinding';
import FeatureStore from '../utils/FeatureStore';
import workspaceActions from './actions';
import {
  createWorkspaceRequest,
  deleteWorkspaceRequest,
  getUserWorkspacesRequest,
  updateWorkspaceRequest,
} from './api';
import { WORKSPACES_ROUTES } from './constants';

import type { Actions } from '../../actions/lib/actions';
import { KEEP_WS_LOADED_USID } from '../../config';
import type Service from '../../models/Service';
import type { DashboardStores } from '../dashboard';
import type Workspace from './models/Workspace';
import { moveVisibleItem, sortWorkspaces } from './order';
import {
  POPOUT_EVENT,
  POPOUT_FOCUS,
  type PopoutEvent,
  type SavedPopout,
  assignServices,
  neighbourOf,
  sanitizePopouts,
} from './popouts';

const debug = require('../../preload-safe-debug')(
  'Ferdium:feature:workspaces:store',
);

// Calculate animation duration based on user's motion preferences
const getDrawerAnimationDuration = () => {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return 500;
  }

  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  return prefersReducedMotion ? 0 : 500;
};

export default class WorkspacesStore extends FeatureStore {
  @observable isFeatureActive = false;

  @observable activeWorkspace: Workspace | undefined;

  @observable nextWorkspace: Workspace | undefined;

  @observable workspaceBeingEdited: any = null; // TODO: [TS DEBT] fix type later

  @observable isSwitchingWorkspace = false;

  @observable isWorkspaceDrawerOpen = false;

  @observable isSettingsRouteActive = false;

  /** The popped-out workspace whose window has focus, if any. */
  @observable focusedPopoutId: string | null = null;

  /** The popped-out workspace being dragged back over the main window. */
  @observable dockingWorkspaceId: string | null = null;

  /** The workspace tab being dragged out of the main window. */
  @observable tearOff: { name: string; x: number; y: number } | null = null;

  /** Where to open pop-outs the user dropped somewhere, by workspace id. */
  popoutPositions = new Map<string, { x: number; y: number }>();

  stores: any; // TODO: [TS DEBT] fix type later

  actions: Actions | undefined;

  constructor() {
    super();

    makeObservable(this);
  }

  // TODO: [TS DEBT] fix type later
  @computed get workspaces(): any[] {
    if (!this.isFeatureActive) return [];
    return sortWorkspaces(
      getUserWorkspacesRequest.result || [],
      this.stores.settings.app.workspaceOrder,
    );
  }

  @computed get settings() {
    return localStorage.getItem('workspaces') || {};
  }

  @computed get userHasWorkspaces() {
    return getUserWorkspacesRequest.wasExecuted && this.workspaces.length > 0;
  }

  // eslint-disable-next-line @typescript-eslint/class-literal-property-style
  @computed get isUserAllowedToUseFeature() {
    return true;
  }

  @computed get isAnyWorkspaceActive() {
    return !!this.activeWorkspace;
  }

  /** Workspaces that are open in their own window, oldest first. */
  @computed get popouts(): SavedPopout[] {
    if (!this.isFeatureActive) return [];
    return sanitizePopouts(this.stores.settings.app.workspacePopouts).filter(
      ({ id }) => this._getWorkspaceById(id),
    );
  }

  /** Workspaces that are tabs in the main window. */
  @computed get dockedWorkspaces(): any[] {
    return this.workspaces.filter(workspace => !this.isPoppedOut(workspace.id));
  }

  @computed({ equals: comparer.structural })
  get popoutServiceIds(): Map<string, string[]> {
    return assignServices(this.popouts, this.workspaces);
  }

  /** Services that are shown in another window than the main one. */
  @computed({ equals: comparer.structural })
  get poppedOutServiceIds(): Set<string> {
    return new Set([...this.popoutServiceIds.values()].flat());
  }

  // ========== PRIVATE PROPERTIES ========= //

  _wasDrawerOpenBeforeSettingsRoute = false;

  _allActions = [];

  _allReactions = [];

  // ========== PUBLIC API ========= //

  @action start(stores, actions) {
    debug('WorkspacesStore::start');
    this.stores = stores;
    this.actions = actions;

    // ACTIONS

    this._allActions = createActionBindings([
      [workspaceActions.toggleWorkspaceDrawer, this._toggleWorkspaceDrawer],
      [workspaceActions.openWorkspaceSettings, this._openWorkspaceSettings],
      [workspaceActions.edit, this._edit],
      [workspaceActions.create, this._create],
      [workspaceActions.delete, this._delete],
      [workspaceActions.update, this._update],
      [workspaceActions.activate, this._setActivateWorkspace],
      [workspaceActions.deactivate, this._deactivateActiveWorkspace],
      [
        workspaceActions.toggleKeepAllWorkspacesLoadedSetting,
        this._toggleKeepAllWorkspacesLoadedSetting,
      ],
      [workspaceActions.toggleKeepLoaded, this._toggleKeepLoaded],
      [workspaceActions.reorder, this._reorder],
      [workspaceActions.popOut, this._popOut],
      [workspaceActions.dock, this._dock],
    ]);
    this._registerActions(this._allActions);

    // REACTIONS

    this._allReactions = createReactions([
      this._openDrawerWithSettingsReaction,
      this._cleanupInvalidServiceReferences,
      this._setActiveServiceOnWorkspaceSwitchReaction,
      this._activateLastUsedWorkspaceReaction,
      this._setWorkspaceBeingEditedReaction,
      this._keepPopoutsOutOfMainWindowReaction,
    ]);
    this._registerReactions(this._allReactions);

    ipcRenderer.on(POPOUT_EVENT, this._handlePopoutEvent);

    this.isFeatureActive = true;
  }

  @action reset() {
    this._setActiveWorkspace(null);
    this._setNextWorkspace(null);
    this.workspaceBeingEdited = null;
    this._setIsSwitchingWorkspace(false);
    this.isWorkspaceDrawerOpen = false;
    this.focusedPopoutId = null;
    this.setDockingWorkspace(null);
    this.setTearOff(null);
  }

  @action stop() {
    super.stop();
    debug('WorkspacesStore::stop');
    ipcRenderer.off(POPOUT_EVENT, this._handlePopoutEvent);
    this.reset();
    this.isFeatureActive = false;
  }

  /** The services for the main window, which has no popped-out ones. */
  filterServicesByActiveWorkspace = services => {
    const { activeWorkspace, isFeatureActive } = this;
    if (isFeatureActive && activeWorkspace) {
      return this.withoutPoppedOut(this.getWorkspaceServices(activeWorkspace));
    }
    return this.withoutPoppedOut(services);
  };

  withoutPoppedOut(services: Service[]): Service[] {
    const { poppedOutServiceIds } = this;
    return poppedOutServiceIds.size === 0
      ? services
      : services.filter(service => !poppedOutServiceIds.has(service.id));
  }

  isPoppedOut(workspaceId: string | null): boolean {
    return this.popouts.some(({ id }) => id === workspaceId);
  }

  /** The pop-out that shows this service, if it is not in the main window. */
  popoutOfService(serviceId: string): SavedPopout | undefined {
    return this.popouts.find(({ id }) =>
      this.popoutServiceIds.get(id)?.includes(serviceId),
    );
  }

  /** The services a pop-out shows. */
  getPopoutServices(id: string): Service[] {
    const { services, settings } = this.stores;
    return (this.popoutServiceIds.get(id) ?? [])
      .map(serviceId => services.one(serviceId))
      .filter(
        service =>
          service &&
          !service.isTodosService &&
          (service.isEnabled || settings.app.showDisabledServices),
      );
  }

  /** The service selected in a pop-out. */
  getPopoutActiveService(id: string): Service | undefined {
    const services = this.getPopoutServices(id);
    const saved = this.popouts.find(popout => popout.id === id);
    return (
      services.find(service => service.id === saved?.activeServiceId) ??
      services.find(service => service.isEnabled) ??
      services[0]
    );
  }

  /** The dashboard of a pop-out: its own services and saved layout. */
  getPopoutDashboard(id: string): DashboardStores {
    const { stores } = this;
    const getServices = () => this.getPopoutServices(id);
    return {
      settings: stores.settings,
      services: {
        get allDisplayed() {
          return getServices();
        },
      },
      layoutKey: id,
    };
  }

  setPopoutActiveService(id: string, activeServiceId: string) {
    this._savePopouts(
      this.popouts.map(popout =>
        popout.id === id ? { ...popout, activeServiceId } : popout,
      ),
    );
  }

  focusPopout(id: string) {
    ipcRenderer.send(POPOUT_FOCUS, id);
  }

  @action setDockingWorkspace(id: string | null) {
    this.dockingWorkspaceId = id;
  }

  @action setTearOff(tearOff: WorkspacesStore['tearOff']) {
    this.tearOff = tearOff;
  }

  getWorkspaceServices(workspace) {
    const { services } = this.stores;
    return workspace.services.map(id => services.one(id)).filter(s => !!s);
  }

  // ========== PRIVATE METHODS ========= //

  _getWorkspaceById = id => this.workspaces.find(w => w.id === id);

  _savePopouts(workspacePopouts: SavedPopout[]) {
    this.actions?.settings.update({ type: 'app', data: { workspacePopouts } });
  }

  _updateSettings = changes => {
    localStorage.setItem('workspaces', {
      ...this.settings,
      ...changes,
    });
  };

  // Actions

  @action _edit = ({ workspace }) => {
    this.stores.router.push(`/settings/workspaces/edit/${workspace.id}`);
  };

  @action _create = async ({ name }) => {
    const workspace = await createWorkspaceRequest.execute(name).promise;
    await getUserWorkspacesRequest.result.push(workspace);
    this._edit({ workspace });
  };

  @action _delete = async ({ workspace }) => {
    await deleteWorkspaceRequest.execute(workspace).promise;
    await getUserWorkspacesRequest.result.remove(workspace);
    this.stores.router.push('/settings/workspaces');
    if (this.activeWorkspace === workspace) {
      this._deactivateActiveWorkspace();
    }
  };

  @action _update = async ({ workspace }) => {
    await updateWorkspaceRequest.execute(workspace).promise;
    // Path local result optimistically
    const localWorkspace = this._getWorkspaceById(workspace.id);
    Object.assign(localWorkspace, workspace);
    this.stores.router.push('/settings/workspaces');
  };

  @action _setNextWorkspace(workspace) {
    this.nextWorkspace = workspace;
  }

  @action _setIsSwitchingWorkspace(bool) {
    this.isSwitchingWorkspace = bool;
  }

  @action _setActiveWorkspace(workspace) {
    this.activeWorkspace = workspace;
  }

  @action _setActivateWorkspace = ({ workspace }) => {
    if (this.isPoppedOut(workspace.id)) {
      this.focusPopout(workspace.id);
      return;
    }

    // Indicate that we are switching to another workspace
    this._setIsSwitchingWorkspace(true);
    this._setNextWorkspace(workspace);

    const animationDuration = getDrawerAnimationDuration();
    // Delay switching to next workspace until after drawer animation completes
    // This prevents the service refresh from interrupting the drawer close animation
    setTimeout(() => {
      this._setActiveWorkspace(workspace);
      this._updateSettings({ lastActiveWorkspace: workspace.id });
    }, animationDuration + 50);
    // Indicate that we are done switching to the next workspace
    setTimeout(() => {
      this._setIsSwitchingWorkspace(false);
      this._setNextWorkspace(null);
      this._updateSplitModeServices(workspace);
    }, animationDuration + 100);
  };

  @action _deactivateActiveWorkspace = () => {
    // Indicate that we are switching to default workspace
    this._setIsSwitchingWorkspace(true);
    this._setNextWorkspace(null);
    this._updateSettings({ lastActiveWorkspace: null });

    const animationDuration = getDrawerAnimationDuration();
    // Delay switching to next workspace until after drawer animation completes
    // This prevents the service refresh from interrupting the drawer close animation
    setTimeout(() => {
      this._setActiveWorkspace(null);
    }, animationDuration + 50);
    // Indicate that we are done switching to the default workspace
    setTimeout(() => {
      this._setIsSwitchingWorkspace(false);
      this._updateSplitModeServices(null);
    }, animationDuration + 100);
  };

  /** In split mode, only show the services of the given workspace (or all). */
  _updateSplitModeServices(workspace: Workspace | null) {
    if (!this.stores.settings.app.splitMode) return;
    const serviceNames =
      workspace &&
      new Set(
        this.getWorkspaceServices(workspace).map(service => service.name),
      );
    for (const wrapper of document.querySelectorAll<HTMLDivElement>(
      '.services__webview-wrapper',
    )) {
      wrapper.style.display =
        !serviceNames || serviceNames.has(wrapper.dataset.name) ? '' : 'none';
    }
  }

  /**
   * Switch the main window without the usual delay. That delay is there for
   * the workspace drawer; here the tab itself comes or goes.
   */
  @action _switchImmediately(workspace: Workspace | null) {
    this._setActiveWorkspace(workspace);
    this._updateSettings({ lastActiveWorkspace: workspace?.id ?? null });
    setTimeout(() => this._updateSplitModeServices(workspace), 0);
  }

  /** Move a workspace out of the main window into its own window. */
  @action _popOut = ({
    workspace,
    position,
  }: {
    workspace: Workspace;
    position?: { x: number; y: number };
  }) => {
    const id = workspace.id as string | null;
    if (!id) return;
    if (this.isPoppedOut(id)) {
      this.focusPopout(id);
      return;
    }

    const neighbour = neighbourOf(
      this.dockedWorkspaces,
      this._getWorkspaceById(id),
    );
    const activeService: Service | undefined = this.stores.services.active;
    const activeServiceId =
      activeService && workspace.services.includes(activeService.id)
        ? activeService.id
        : undefined;

    this._rememberPages(workspace);
    if (position) this.popoutPositions.set(id, position);
    if (this.activeWorkspace === this._getWorkspaceById(id)) {
      this._switchImmediately(neighbour ?? null);
    }
    this._savePopouts([...this.popouts, { id, activeServiceId }]);
  };

  /** Put a popped-out workspace back into the main window as a tab. */
  @action _dock = ({
    workspace,
    index,
  }: {
    workspace: Workspace;
    index?: number;
  }) => {
    const id = workspace.id as string | null;
    this.setDockingWorkspace(null);
    if (!id || !this.isPoppedOut(id)) return;

    const activeService = this.getPopoutActiveService(id);
    this._rememberPages(workspace);
    if (this.focusedPopoutId === id) this.focusedPopoutId = null;
    this._savePopouts(this.popouts.filter(popout => popout.id !== id));

    const docked = this._getWorkspaceById(id);
    if (index !== undefined) {
      const oldIndex = this.dockedWorkspaces.indexOf(docked);
      const newIndex = Math.min(index, this.dockedWorkspaces.length - 1);
      this._reorder({ oldIndex, newIndex });
    }
    this._switchImmediately(docked);
    if (activeService) {
      // Once the main window has settled on a service of its own choice.
      setTimeout(() => {
        this.actions?.service.setActive({
          serviceId: activeService.id,
          keepActiveRoute: true,
        });
      }, 0);
    }
  };

  /**
   * A page can't move between windows, it has to be opened again. Remember
   * where each service of the workspace is, so it reopens there.
   */
  _rememberPages(workspace: Workspace) {
    for (const service of this.getWorkspaceServices(workspace)) {
      service.rememberPage();
    }
  }

  _handlePopoutEvent = (_event: unknown, { id, type }: PopoutEvent) => {
    const popout = this.popouts.find(({ id: other }) => String(other) === id);
    runInAction(() => {
      if (type === 'main-focus') {
        this.focusedPopoutId = null;
      } else if (popout && type === 'focus') {
        this.focusedPopoutId = popout.id;
      } else if (popout && type === 'drag-over') {
        this.setDockingWorkspace(popout.id);
      } else if (type === 'drag-out') {
        this.setDockingWorkspace(null);
      }
    });
    if (popout && type === 'dock') {
      this._dock({ workspace: this._getWorkspaceById(popout.id) });
    }
  };

  @action _toggleWorkspaceDrawer = () => {
    this.isWorkspaceDrawerOpen = !this.isWorkspaceDrawerOpen;
  };

  @action _openWorkspaceSettings = () => {
    if (!this.actions) {
      return;
    }
    this.actions.ui.openSettings({ path: 'workspaces' });
  };

  @action reorderServicesOfActiveWorkspace = async ({ oldIndex, newIndex }) => {
    if (!this.activeWorkspace) {
      return;
    }

    const { services = [] } = this.activeWorkspace;
    // Move services from the old to the new position
    services.splice(newIndex, 0, services.splice(oldIndex, 1)[0]);
    await updateWorkspaceRequest.execute(this.activeWorkspace).promise;
  };

  @action _setOpenDrawerWithSettings() {
    const { router } = this.stores;
    const isWorkspaceSettingsRoute = router.location.pathname.includes(
      WORKSPACES_ROUTES.ROOT,
    );
    const isSwitchingToSettingsRoute =
      !this.isSettingsRouteActive && isWorkspaceSettingsRoute;
    const isLeavingSettingsRoute =
      !isWorkspaceSettingsRoute && this.isSettingsRouteActive;

    if (isSwitchingToSettingsRoute) {
      this.isSettingsRouteActive = true;
      this._wasDrawerOpenBeforeSettingsRoute = this.isWorkspaceDrawerOpen;
      if (!this._wasDrawerOpenBeforeSettingsRoute) {
        workspaceActions.toggleWorkspaceDrawer();
      }
    } else if (isLeavingSettingsRoute) {
      this.isSettingsRouteActive = false;
      if (
        !this._wasDrawerOpenBeforeSettingsRoute &&
        this.isWorkspaceDrawerOpen
      ) {
        workspaceActions.toggleWorkspaceDrawer();
      }
    }
  }

  @action _setWorkspaceBeingEdited(match) {
    this.workspaceBeingEdited = this._getWorkspaceById(match.id);
  }

  _toggleKeepAllWorkspacesLoadedSetting = async () => {
    this._updateSettings({
      keepAllWorkspacesLoaded: !this.settings.keepAllWorkspacesLoaded,
    });
  };

  /**
   * Flip one workspace's "keep running in the background" flag straight from
   * its tab, without opening the workspace settings.
   */
  @action _toggleKeepLoaded = async ({ workspace }) => {
    const localWorkspace = this._getWorkspaceById(workspace.id);
    if (!localWorkspace) return;
    const previous = [...localWorkspace.services];
    const services = previous.includes(KEEP_WS_LOADED_USID)
      ? previous.filter(id => id !== KEEP_WS_LOADED_USID)
      : [...previous, KEEP_WS_LOADED_USID];
    // Update the tab right away; roll back if saving fails.
    localWorkspace.services.replace(services);
    try {
      await updateWorkspaceRequest.execute({
        id: localWorkspace.id,
        name: localWorkspace.name,
        services,
      }).promise;
    } catch (error) {
      debug('toggleKeepLoaded failed', error);
      localWorkspace.services.replace(previous);
    }
  };

  /**
   * Move a workspace to another position. Saved in the app settings, because
   * the server API has no way to change a workspace's order. The indexes count
   * the tabs in the main window.
   */
  @action _reorder = ({ oldIndex, newIndex }) => {
    if (oldIndex === newIndex) return;
    this.actions?.settings.update({
      type: 'app',
      data: {
        workspaceOrder: moveVisibleItem(
          this.workspaces.map(workspace => workspace.id),
          id => !this.isPoppedOut(id),
          oldIndex,
          newIndex,
        ),
      },
    });
  };

  // Reactions

  _setWorkspaceBeingEditedReaction = () => {
    const { pathname } = this.stores.router.location;
    const match = matchRoute('/settings/workspaces/edit/:id', pathname);
    if (match) {
      this._setWorkspaceBeingEdited(match);
    }
  };

  _setActiveServiceOnWorkspaceSwitchReaction = () => {
    if (!this.isFeatureActive) return;
    if (this.activeWorkspace) {
      const activeService = this.stores.services.active;
      const workspaceServices = this.withoutPoppedOut(
        this.getWorkspaceServices(this.activeWorkspace),
      );
      if (workspaceServices.length <= 0) return;
      const isActiveServiceInWorkspace =
        workspaceServices.includes(activeService);
      if (!isActiveServiceInWorkspace && this.actions) {
        this.actions.service.setActive({
          serviceId: workspaceServices[0].id,
          keepActiveRoute: true,
        });
      }
    }
  };

  _activateLastUsedWorkspaceReaction = () => {
    debug('_activateLastUsedWorkspaceReaction');
    if (!this.activeWorkspace && this.userHasWorkspaces) {
      const { lastActiveWorkspace } = this.settings;
      if (lastActiveWorkspace) {
        const workspace = this._getWorkspaceById(lastActiveWorkspace);
        if (workspace && !this.isPoppedOut(workspace.id)) {
          this._setActivateWorkspace({ workspace });
        }
      }
    }
  };

  /**
   * The main window must not hold on to a workspace or service that is open in
   * its own window. Usually popping out takes care of that; this also covers
   * startup and adding a service to a popped-out workspace.
   */
  _keepPopoutsOutOfMainWindowReaction = () => {
    if (this.activeWorkspace && this.isPoppedOut(this.activeWorkspace.id)) {
      this._setActiveWorkspace(null);
    }
    const activeService: Service | undefined = this.stores.services.active;
    if (activeService && this.poppedOutServiceIds.has(activeService.id)) {
      this.actions?.service.blurActive();
    }
  };

  _openDrawerWithSettingsReaction = () => {
    this._setOpenDrawerWithSettings();
  };

  _cleanupInvalidServiceReferences = () => {
    const { services } = this.stores;
    const { allServicesRequest } = services;
    const servicesHaveBeenLoaded =
      allServicesRequest.wasExecuted && !allServicesRequest.isError;
    // Loop through all workspaces and remove invalid service ids (locally)
    for (const workspace of this.workspaces) {
      for (const serviceId of workspace.services) {
        if (
          servicesHaveBeenLoaded &&
          !services.one(serviceId) &&
          serviceId !== KEEP_WS_LOADED_USID
        ) {
          workspace.services.remove(serviceId);
        }
      }
    }
  };
}
