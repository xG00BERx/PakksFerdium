import { mdiBell, mdiBellOff, mdiPlus } from '@mdi/js';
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
    defaultMessage: 'Right-click to edit',
  },
  backgroundOn: {
    id: 'workspaceTabs.backgroundOn',
    defaultMessage:
      'Runs in the background: alerts and unread counts come through while you are on another tab. Click to stop.',
  },
  backgroundOff: {
    id: 'workspaceTabs.backgroundOff',
    defaultMessage:
      'Sleeps while you are on another tab: no alerts from it. Click to keep it running in the background.',
  },
  backgroundForcedOn: {
    id: 'workspaceTabs.backgroundForcedOn',
    defaultMessage:
      'Runs in the background because "Keep all workspaces running in the background" is on in Settings.',
  },
});

interface IProps extends WrappedComponentProps {
  /** `titlebar` sits inside the Windows title bar, `strip` above services. */
  variant: 'titlebar' | 'strip';
  stores?: RealStores;
}

/**
 * Unread messages across the given services. Only services that are running
 * count: a workspace that sleeps in the background has no live counts (click
 * the bell on its tab to keep it running).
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
    onEdit,
    title,
    background,
  }: {
    key: string;
    label: string;
    isActive: boolean;
    unread: number;
    onClick: () => void;
    onEdit?: () => void;
    title?: string;
    /** The per-tab "run in the background" bell. */
    background?: {
      on: boolean;
      locked: boolean;
      title: string;
      onToggle: () => void;
    };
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
          onEdit
            ? event => {
                event.preventDefault();
                onEdit();
              }
            : undefined
        }
      >
        {background && (
          <span
            role="switch"
            aria-checked={background.on}
            aria-disabled={background.locked}
            tabIndex={-1}
            title={background.title}
            className={classnames('workspace-tabs__bg', {
              'is-on': background.on,
              'is-locked': background.locked,
            })}
            onClick={event => {
              event.stopPropagation();
              if (!background.locked) {
                background.onToggle();
              }
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                if (!background.locked) {
                  background.onToggle();
                }
              }
            }}
          >
            <Icon icon={background.on ? mdiBell : mdiBellOff} size={0.55} />
          </span>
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

  backgroundToggle(workspace: Workspace, keepAll: boolean) {
    const { intl } = this.props;
    if (keepAll) {
      return {
        on: true,
        locked: true,
        title: intl.formatMessage(messages.backgroundForcedOn),
        onToggle: () => {},
      };
    }
    const on = workspace.services.includes(KEEP_WS_LOADED_USID);
    return {
      on,
      locked: false,
      title: intl.formatMessage(
        on ? messages.backgroundOn : messages.backgroundOff,
      ),
      onToggle: () => workspaceActions.toggleKeepLoaded({ workspace }),
    };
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
    const keepAll = Boolean(workspaceStore.settings.keepAllWorkspacesLoaded);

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
            title: `${workspace.name ?? ''} (${editHint})`,
            onClick: () => {
              if (current !== workspace) {
                workspaceActions.activate({ workspace });
              }
            },
            onEdit: () => workspaceActions.edit({ workspace }),
            background: this.backgroundToggle(workspace, keepAll),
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
