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
});

interface IProps extends WrappedComponentProps {
  /** `titlebar` sits inside the Windows title bar, `strip` above services. */
  variant: 'titlebar' | 'strip';
  stores?: RealStores;
}

/**
 * Unread messages across the given services. Only services that are running
 * count: a workspace that isn't kept loaded has no live counts (turn on
 * "Keep all workspaces running in the background" for those).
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
  }: {
    key: string;
    label: string;
    isActive: boolean;
    unread: number;
    onClick: () => void;
    onEdit?: () => void;
    title?: string;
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
        <span className="workspace-tabs__label">{label}</span>
        {unread > 0 && !isActive && (
          <span className="workspace-tabs__badge">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    );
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
            title: `${workspace.name ?? ''} (${editHint})`,
            onClick: () => {
              if (current !== workspace) {
                workspaceActions.activate({ workspace });
              }
            },
            onEdit: () => workspaceActions.edit({ workspace }),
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
