import { mdiDockWindow, mdiLock } from '@mdi/js';
import classnames from 'classnames';
import { inject, observer } from 'mobx-react';
import {
  Component,
  type DragEvent as ReactDragEvent,
  type ReactElement,
} from 'react';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
import type { Actions } from '../../../actions/lib/actions';
import ServiceView from '../../../components/services/content/ServiceView';
import Icon from '../../../components/ui/icon';
import type Service from '../../../models/Service';
import type { RealStores } from '../../../stores';
import workspaceActions from '../actions';
import { workspaceStore } from '../index';
import type Workspace from '../models/Workspace';
import { dropIndex } from '../popouts';
import PopoutWindow from './PopoutWindow';

const messages = defineMessages({
  dock: {
    id: 'workspacePopout.dock',
    defaultMessage: 'Return to main window',
  },
  dragHint: {
    id: 'workspacePopout.dragHint',
    defaultMessage: 'Drag onto the main window to put it back',
  },
  dropHere: {
    id: 'workspacePopout.dropHere',
    defaultMessage: 'Let go to put {name} back here',
  },
  tearOff: {
    id: 'workspacePopout.tearOff',
    defaultMessage: 'Let go to open {name} in its own window',
  },
  empty: {
    id: 'workspacePopout.empty',
    defaultMessage:
      'Nothing to show here. The services of this workspace are disabled, removed, or open in another window.',
  },
  locked: {
    id: 'workspacePopout.locked',
    defaultMessage: 'Ferdium is locked. Unlock it in the main window.',
  },
});

/** If the browser never reports the end of a drag, dock after this (ms). */
const DRAG_END_TIMEOUT = 500;

interface IProps extends WrappedComponentProps {
  stores?: RealStores;
  actions?: Actions;
}

/** Position among the main window's tabs, or undefined when not on them. */
const tabIndexAt = (x: number, y: number): number | undefined => {
  const strip = document.querySelector('.workspace-tabs__sortable');
  const bounds = strip?.parentElement?.getBoundingClientRect();
  if (!strip || !bounds || y > bounds.bottom) return undefined;
  const centers = [...strip.children].map(tab => {
    const { left, width } = tab.getBoundingClientRect();
    return left + width / 2;
  });
  return dropIndex(centers, x);
};

/**
 * The windows of popped-out workspaces, and what the main window shows while a
 * workspace is dragged out of it or back into it.
 */
@inject('stores', 'actions')
@observer
class WorkspacePopouts extends Component<IProps> {
  /** Set once a workspace is dropped on the main window. */
  dropped: { workspace: Workspace; index?: number } | null = null;

  dropTimeout: ReturnType<typeof setTimeout> | null = null;

  componentWillUnmount() {
    if (this.dropTimeout) clearTimeout(this.dropTimeout);
  }

  startDrag(event: ReactDragEvent, workspace: Workspace) {
    // eslint-disable-next-line no-param-reassign
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', workspace.name ?? '');
    this.dropped = null;
    // Deferred: changing the page while a drag starts can cancel it.
    setTimeout(() => workspaceStore.setDockingWorkspace(workspace.id), 0);

    // When the mouse leaves the window in one quick pull, the system may not
    // take over the drag. Then there is no drop, just the mouse being released.
    const view = event.currentTarget.ownerDocument.defaultView;
    view?.addEventListener(
      'mouseup',
      ({ screenX, screenY }) => {
        if (workspaceStore.dockingWorkspaceId !== workspace.id) return;
        const x = screenX - window.screenX;
        const y = screenY - window.screenY;
        if (
          x >= 0 &&
          y >= 0 &&
          x < window.outerWidth &&
          y < window.outerHeight
        ) {
          this.dropped = { workspace };
        }
        this.endDrag();
      },
      { once: true },
    );
  }

  drop(event: ReactDragEvent, workspace: Workspace) {
    event.preventDefault();
    this.dropped = {
      workspace,
      index: tabIndexAt(event.clientX, event.clientY),
    };
    // Docking closes the window the drag started in, so let the drag end first.
    this.dropTimeout = setTimeout(() => this.endDrag(), DRAG_END_TIMEOUT);
  }

  endDrag = () => {
    if (this.dropTimeout) clearTimeout(this.dropTimeout);
    this.dropTimeout = null;
    const { dropped } = this;
    this.dropped = null;
    // Same reason as in startDrag, for a drag that ends right away.
    setTimeout(() => workspaceStore.setDockingWorkspace(null), 0);
    if (dropped) setTimeout(() => workspaceActions.dock(dropped), 0);
  };

  renderDropTarget(): ReactElement | null {
    const { intl } = this.props;
    const workspace = workspaceStore.workspaces.find(
      ({ id }) => id === workspaceStore.dockingWorkspaceId,
    );
    if (!workspace) return null;
    return (
      <div
        className="workspace-drop-target"
        // The mouse only moves here once the drag is over.
        onMouseMove={this.endDrag}
        onDragOver={event => {
          event.preventDefault();
          // eslint-disable-next-line no-param-reassign
          event.dataTransfer.dropEffect = 'move';
        }}
        onDrop={event => this.drop(event, workspace)}
      >
        <span className="workspace-drop-target__hint">
          {intl.formatMessage(messages.dropHere, { name: workspace.name })}
        </span>
      </div>
    );
  }

  renderTearOff(): ReactElement | null {
    const { tearOff } = workspaceStore;
    if (!tearOff) return null;
    return (
      <div
        className="workspace-tear-off"
        style={{ left: tearOff.x, top: tearOff.y }}
      >
        {this.props.intl.formatMessage(messages.tearOff, {
          name: tearOff.name,
        })}
      </div>
    );
  }

  renderBar(workspace: Workspace, services: Service[]): ReactElement {
    const { actions, intl } = this.props;
    const active = workspaceStore.getPopoutActiveService(workspace.id!);
    return (
      <div className="workspace-popout__bar">
        <div
          className="workspace-popout__tab"
          draggable
          title={intl.formatMessage(messages.dragHint)}
          onDragStart={event => this.startDrag(event, workspace)}
          onDragEnd={this.endDrag}
        >
          {workspace.name}
        </div>
        <div className="workspace-popout__services" role="tablist">
          {services.map(service => {
            const name = service.name || service.recipe.name;
            const unread = service.unreadDirectMessageCount;
            return (
              <button
                key={service.id}
                type="button"
                role="tab"
                aria-selected={service === active}
                aria-label={name}
                title={name}
                className={classnames('workspace-popout__service', {
                  'is-active': service === active,
                  'is-disabled': !service.isEnabled,
                })}
                onClick={() =>
                  actions!.service.setActive({ serviceId: service.id })
                }
              >
                <img src={service.icon} alt="" draggable={false} />
                {unread > 0 && (
                  <span className="workspace-popout__badge">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="workspace-popout__dock"
          onClick={() => workspaceActions.dock({ workspace })}
        >
          <Icon icon={mdiDockWindow} size={0.7} />
          {intl.formatMessage(messages.dock)}
        </button>
      </div>
    );
  }

  renderServices(id: string, services: Service[]): ReactElement {
    const { actions, stores, intl } = this.props;
    const { setWebviewReference, detachService, reload, updateService } =
      actions!.service;
    if (services.length === 0) {
      return (
        <div className="workspace-popout__message">
          {intl.formatMessage(messages.empty)}
        </div>
      );
    }
    return (
      <div className="services">
        {services.map(service => (
          <ServiceView
            key={service.id}
            service={service}
            popoutId={id}
            setWebviewRef={setWebviewReference}
            detachService={detachService}
            reload={() => reload({ serviceId: service.id })}
            edit={() =>
              actions!.ui.openSettings({ path: `services/edit/${service.id}` })
            }
            enable={() =>
              updateService({
                serviceId: service.id,
                serviceData: { isEnabled: true },
                redirect: false,
              })
            }
            isSpellcheckerEnabled={stores!.settings.app.enableSpellchecking}
          />
        ))}
      </div>
    );
  }

  render(): ReactElement {
    const { stores, intl } = this.props;
    const { locked } = stores!.settings.app;

    return (
      <>
        {this.renderTearOff()}
        {this.renderDropTarget()}
        {workspaceStore.popouts.map(({ id }) => {
          const workspace: Workspace = workspaceStore._getWorkspaceById(id);
          const services = workspaceStore.getPopoutServices(id);
          return (
            <PopoutWindow
              key={id}
              id={id}
              title={`${workspace.name} - Ferdium`}
              position={workspaceStore.popoutPositions.get(id)}
              onBlocked={() => workspaceActions.dock({ workspace })}
            >
              <div className="workspace-popout">
                {locked ? (
                  <div className="workspace-popout__message">
                    <Icon icon={mdiLock} size={2} />
                    {intl.formatMessage(messages.locked)}
                  </div>
                ) : (
                  <>
                    {this.renderBar(workspace, services)}
                    {this.renderServices(id, services)}
                  </>
                )}
              </div>
            </PopoutWindow>
          );
        })}
      </>
    );
  }
}

export default injectIntl(WorkspacePopouts);
