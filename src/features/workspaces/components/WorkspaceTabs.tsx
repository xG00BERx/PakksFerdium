import { Menu } from '@electron/remote';
import { mdiPlus } from '@mdi/js';
import classnames from 'classnames';
import { inject, observer } from 'mobx-react';
import {
  Component,
  type PropsWithChildren,
  type ReactElement,
  createRef,
} from 'react';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
import { SortableContainer, SortableElement } from 'react-sortable-hoc';
import Icon from '../../../components/ui/icon';
import { KEEP_WS_LOADED_USID } from '../../../config';
import type Service from '../../../models/Service';
import type { RealStores } from '../../../stores';
import workspaceActions from '../actions';
import { workspaceStore } from '../index';
import type Workspace from '../models/Workspace';

const messages = defineMessages({
  allServices: {
    id: 'workspaceTabs.allServices',
    defaultMessage: 'All services',
  },
  addWorkspace: {
    id: 'workspaceTabs.addWorkspace',
    defaultMessage: 'Add or edit workspaces',
  },
  editHint: {
    id: 'workspaceTabs.editHint',
    defaultMessage: 'Drag out for its own window, right-click for options',
  },
  runsInBackground: {
    id: 'workspaceTabs.runsInBackground',
    defaultMessage: 'Runs in the background (alerts on)',
  },
  sleepsInBackground: {
    id: 'workspaceTabs.sleepsInBackground',
    defaultMessage: 'Sleeps when not open (no alerts)',
  },
  menuRunInBackground: {
    id: 'workspaceTabs.menuRunInBackground',
    defaultMessage: 'Run in background (get alerts from this tab)',
  },
  menuEdit: {
    id: 'workspaceTabs.menuEdit',
    defaultMessage: 'Edit workspace',
  },
  menuPopOut: {
    id: 'workspaceTabs.menuPopOut',
    defaultMessage: 'Move to its own window',
  },
});

interface IProps extends WrappedComponentProps {
  /** `titlebar` sits inside the Windows title bar, `strip` above services. */
  variant: 'titlebar' | 'strip';
  stores?: RealStores;
}

/**
 * Unread messages across the given services. Only services that are running
 * count: a workspace that sleeps in the background has no live counts
 * (right-click its tab and tick "Run in background" to keep it running).
 */
const unreadCount = (services: Service[], loaded: Set<Service>): number =>
  services
    .filter(
      service => service.isEnabled && !service.isMuted && loaded.has(service),
    )
    .reduce((sum, service) => sum + service.unreadDirectMessageCount, 0);

interface ITabProps {
  label: string;
  isActive: boolean;
  unread: number;
  onClick: () => void;
  onMenu?: () => void;
  title?: string;
  /** Show the small "runs in background" dot (not clickable). */
  background?: boolean;
}

const Tab = ({
  label,
  isActive,
  unread,
  onClick,
  onMenu,
  title,
  background,
}: ITabProps): ReactElement => (
  <button
    type="button"
    role="tab"
    aria-selected={isActive}
    title={title}
    className={classnames('workspace-tabs__tab', { 'is-active': isActive })}
    onClick={onClick}
    onContextMenu={
      onMenu
        ? event => {
            event.preventDefault();
            onMenu();
          }
        : undefined
    }
  >
    {background && (
      <span className="workspace-tabs__bg-dot" aria-hidden="true" />
    )}
    <span className="workspace-tabs__label">{label}</span>
    {unread > 0 && !isActive && (
      <span className="workspace-tabs__badge">
        {unread > 99 ? '99+' : unread}
      </span>
    )}
  </button>
);

const SortableTab = SortableElement<ITabProps>(Tab);

const SortableTabs = SortableContainer<PropsWithChildren>(
  ({ children }: PropsWithChildren) => (
    <div className="workspace-tabs__sortable" role="presentation">
      {children}
    </div>
  ),
);

/** The library refuses to drag buttons by default, and our tabs are buttons. */
const allowSortStart = () => false;

/** Space must keep activating the focused tab instead of picking it up. */
const NO_SORT_KEYS = { lift: [], drop: [], cancel: [], up: [], down: [] };

/** How far (px) above or below the tabs a tab must be dragged to come off. */
const TEAR_OFF_DISTANCE = 30;

/** While a tab is dragged, pages must not swallow the mouse. */
const DRAGGING_CLASS = 'workspace-tabs--dragging';

/** On top of that, set once letting go opens the tab in its own window. */
const TEARING_OFF_CLASS = 'workspace-tabs--tearing-off';

/**
 * Browser-style tabs for switching workspaces with one click. Drag a workspace
 * tab sideways to move it, or away from the tabs to open the workspace in its
 * own window; "All services" always stays first.
 */
@inject('stores')
@observer
class WorkspaceTabs extends Component<IProps> {
  strip = createRef<HTMLDivElement>();

  dragged: Workspace | null = null;

  componentWillUnmount() {
    this.stopDragging();
  }

  isOffStrip({ clientX, clientY }: MouseEvent): boolean {
    const bounds = this.strip.current?.getBoundingClientRect();
    return (
      !!bounds &&
      (clientY < bounds.top - TEAR_OFF_DISTANCE ||
        clientY > bounds.bottom + TEAR_OFF_DISTANCE ||
        clientX < -TEAR_OFF_DISTANCE ||
        clientX > window.innerWidth + TEAR_OFF_DISTANCE)
    );
  }

  /**
   * The drag library only notices a drag that starts with a mouse move over
   * the tabs. A quick pull can skip that, so pass on the first move elsewhere.
   */
  watchQuickPull = () => {
    const watching = new AbortController();
    const passOn = (event: MouseEvent) => {
      const tabs = this.strip.current?.querySelector(
        '.workspace-tabs__sortable',
      );
      if (this.dragged) {
        watching.abort();
      } else if (tabs && !tabs.contains(event.target as Node | null)) {
        watching.abort();
        tabs.dispatchEvent(new MouseEvent('mousemove', event));
      }
    };
    const options = { capture: true, signal: watching.signal };
    window.addEventListener('mousemove', passOn, options);
    window.addEventListener('mouseup', () => watching.abort(), options);
  };

  startDragging = ({ index }: { index: number }) => {
    this.dragged = workspaceStore.dockedWorkspaces[index] ?? null;
    document.body.classList.add(DRAGGING_CLASS);
  };

  // The drag library passes on the browser's own mouse event.
  handleDragMove = (event: unknown) => {
    const mouse = event as MouseEvent;
    const isOff = this.isOffStrip(mouse);
    document.body.classList.toggle(TEARING_OFF_CLASS, isOff);
    workspaceStore.setTearOff(
      isOff
        ? {
            name: this.dragged?.name ?? '',
            x: mouse.clientX,
            y: mouse.clientY,
          }
        : null,
    );
  };

  handleDragEnd = (
    { oldIndex, newIndex }: { oldIndex: number; newIndex: number },
    event: unknown,
  ) => {
    const mouse = event as MouseEvent;
    const { dragged } = this;
    this.stopDragging();
    if (dragged && this.isOffStrip(mouse)) {
      // Put the new window's top bar under the cursor.
      workspaceActions.popOut({
        workspace: dragged,
        position: { x: mouse.screenX - 80, y: mouse.screenY - 15 },
      });
    } else {
      workspaceActions.reorder({ oldIndex, newIndex });
    }
  };

  stopDragging() {
    this.dragged = null;
    document.body.classList.remove(DRAGGING_CLASS, TEARING_OFF_CLASS);
    workspaceStore.setTearOff(null);
  }

  /** Right-click menu: own window, run-in-background checkbox, edit. */
  openTabMenu(workspace: Workspace) {
    const { intl } = this.props;
    const on = workspace.services.includes(KEEP_WS_LOADED_USID);
    Menu.buildFromTemplate([
      {
        label: intl.formatMessage(messages.menuPopOut),
        click: () => workspaceActions.popOut({ workspace }),
      },
      { type: 'separator' },
      {
        type: 'checkbox',
        label: intl.formatMessage(messages.menuRunInBackground),
        checked: on,
        click: () => workspaceActions.toggleKeepLoaded({ workspace }),
      },
      { type: 'separator' },
      {
        label: intl.formatMessage(messages.menuEdit),
        click: () => workspaceActions.edit({ workspace }),
      },
    ]).popup();
  }

  render(): ReactElement | null {
    const { variant, stores, intl } = this.props;
    const {
      activeWorkspace,
      dockedWorkspaces,
      isSwitchingWorkspace,
      nextWorkspace,
      workspaces,
    } = workspaceStore;

    if (!stores || workspaces.length === 0) {
      return null;
    }

    const { hideAllServicesWorkspace } = stores.settings.app;
    const current: Workspace | undefined | null = isSwitchingWorkspace
      ? nextWorkspace
      : activeWorkspace;
    const editHint = intl.formatMessage(messages.editHint);
    const loaded = new Set<Service>(stores.services.allDisplayedUnordered);

    return (
      <div
        className={`workspace-tabs workspace-tabs--${variant}`}
        role="tablist"
        ref={this.strip}
        tabIndex={-1}
        onMouseDown={this.watchQuickPull}
      >
        {!hideAllServicesWorkspace && (
          <Tab
            label={intl.formatMessage(messages.allServices)}
            isActive={!current}
            unread={unreadCount(
              workspaceStore.withoutPoppedOut(stores.services.all),
              loaded,
            )}
            onClick={() => {
              if (current) {
                workspaceActions.deactivate();
              }
            }}
          />
        )}
        <SortableTabs
          axis="x"
          lockAxis="x"
          lockToContainerEdges
          lockOffset={0}
          // The tabs shrink to fit and never scroll.
          disableAutoscroll
          distance={5}
          helperClass="is-dragging"
          shouldCancelStart={allowSortStart}
          keyCodes={NO_SORT_KEYS}
          onSortStart={this.startDragging}
          onSortMove={this.handleDragMove}
          onSortEnd={this.handleDragEnd}
        >
          {dockedWorkspaces.map((workspace: Workspace, index: number) => {
            const background = workspace.services.includes(KEEP_WS_LOADED_USID);
            return (
              <SortableTab
                key={workspace.id ?? workspace.name ?? ''}
                index={index}
                label={workspace.name ?? ''}
                isActive={current === workspace}
                unread={unreadCount(
                  workspaceStore.getWorkspaceServices(workspace),
                  loaded,
                )}
                title={`${workspace.name ?? ''}: ${intl.formatMessage(
                  background
                    ? messages.runsInBackground
                    : messages.sleepsInBackground,
                )} (${editHint})`}
                onClick={() => {
                  if (current !== workspace) {
                    workspaceActions.activate({ workspace });
                  }
                }}
                onMenu={() => this.openTabMenu(workspace)}
                background={background}
              />
            );
          })}
        </SortableTabs>
        <button
          type="button"
          className="workspace-tabs__add"
          title={intl.formatMessage(messages.addWorkspace)}
          onClick={() => workspaceActions.openWorkspaceSettings()}
        >
          <Icon icon={mdiPlus} size={0.7} />
        </button>
      </div>
    );
  }
}

export default injectIntl(WorkspaceTabs);
