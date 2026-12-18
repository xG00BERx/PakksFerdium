import { Menu } from '@electron/remote';
import { mdiPlus } from '@mdi/js';
import classnames from 'classnames';
import { inject, observer } from 'mobx-react';
import { Component, type ReactElement } from 'react';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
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
    defaultMessage: 'Right-click for options',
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

/**
 * Browser-style tabs for switching workspaces with one click.
 */
@inject('stores')
@observer
class WorkspaceTabs extends Component<IProps> {
  renderTab({
    key,
    label,
    isActive,
    unread,
    onClick,
    onMenu,
    title,
    background,
  }: {
    key: string;
    label: string;
    isActive: boolean;
    unread: number;
    onClick: () => void;
    onMenu?: () => void;
    title?: string;
    /** Show the small "runs in background" dot (not clickable). */
    background?: boolean;
  }): ReactElement {
    return (
      <button
        key={key}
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
  }

  /** Right-click menu: run-in-background checkbox + edit. */
  openTabMenu(workspace: Workspace) {
    const { intl } = this.props;
    const on = workspace.services.includes(KEEP_WS_LOADED_USID);
    Menu.buildFromTemplate([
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
    const { activeWorkspace, isSwitchingWorkspace, nextWorkspace, workspaces } =
      workspaceStore;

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
      >
        {!hideAllServicesWorkspace &&
          this.renderTab({
            key: '__all__',
            label: intl.formatMessage(messages.allServices),
            isActive: !current,
            unread: unreadCount(stores.services.all, loaded),
            onClick: () => {
              if (current) {
                workspaceActions.deactivate();
              }
            },
          })}
        {workspaces.map((workspace: Workspace) =>
          this.renderTab({
            key: workspace.id ?? workspace.name ?? '',
            label: workspace.name ?? '',
            isActive: current === workspace,
            unread: unreadCount(
              workspaceStore.getWorkspaceServices(workspace),
              loaded,
            ),
            title: `${workspace.name ?? ''}: ${intl.formatMessage(
              workspace.services.includes(KEEP_WS_LOADED_USID)
                ? messages.runsInBackground
                : messages.sleepsInBackground,
            )} (${editHint})`,
            onClick: () => {
              if (current !== workspace) {
                workspaceActions.activate({ workspace });
              }
            },
            onMenu: () => this.openTabMenu(workspace),
            background: workspace.services.includes(KEEP_WS_LOADED_USID),
          }),
        )}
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
