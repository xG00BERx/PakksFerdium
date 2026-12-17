import {
  mdiArrowCollapse,
  mdiArrowExpand,
  mdiEyeOff,
  mdiReload,
} from '@mdi/js';
import classnames from 'classnames';
import { inject, observer } from 'mobx-react';
import { Component, type PointerEvent as ReactPointerEvent } from 'react';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
import {
  type DashboardRect,
  type ResizeDirection,
  dashboardUIState,
  getTileRect,
  hideTile,
  moveRect,
  resizeRect,
  saveTile,
} from '.';
import type { Actions } from '../../actions/lib/actions';
import Icon from '../../components/ui/icon';
import type Service from '../../models/Service';
import type { RealStores } from '../../stores';

const messages = defineMessages({
  maximize: {
    id: 'dashboard.tile.maximize',
    defaultMessage: 'Maximize',
  },
  restore: {
    id: 'dashboard.tile.restore',
    defaultMessage: 'Restore',
  },
  hide: {
    id: 'dashboard.tile.hide',
    defaultMessage: 'Hide from dashboard',
  },
  reload: {
    id: 'dashboard.tile.reload',
    defaultMessage: 'Reload',
  },
});

const RESIZE_DIRECTIONS: ResizeDirection[] = [
  'n',
  's',
  'e',
  'w',
  'ne',
  'nw',
  'se',
  'sw',
];

const DRAGGING_CLASS = 'dashboard--dragging';

interface IProps extends WrappedComponentProps {
  service: Service;
  reload: () => void;
  stores?: RealStores;
  actions?: Actions;
}

interface DragState {
  mode: 'move' | ResizeDirection;
  startX: number;
  startY: number;
  startRect: DashboardRect;
  areaWidth: number;
  areaHeight: number;
}

@inject('stores', 'actions')
@observer
class DashboardTileChrome extends Component<IProps> {
  drag: DragState | null = null;

  componentWillUnmount() {
    this.stopListening();
  }

  startDrag(event: ReactPointerEvent<HTMLElement>, mode: DragState['mode']) {
    if (event.button !== 0) {
      return;
    }
    const { service, stores } = this.props;
    const area = (event.currentTarget as HTMLElement).closest('.services');
    const rect = getTileRect(stores!, service.id);
    if (!area || !rect || dashboardUIState.maximizedId === service.id) {
      this.focusService();
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const bounds = area.getBoundingClientRect();
    this.drag = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startRect: rect,
      areaWidth: bounds.width,
      areaHeight: bounds.height,
    };
    dashboardUIState.setDraft(service.id, rect);
    // Webviews swallow mouse events; turn them off while dragging.
    document.body.classList.add(DRAGGING_CLASS);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onPointerUp);
  }

  onPointerMove = (event: PointerEvent) => {
    const { drag } = this;
    if (!drag) {
      return;
    }
    const dx = (event.clientX - drag.startX) / drag.areaWidth;
    const dy = (event.clientY - drag.startY) / drag.areaHeight;
    const next =
      drag.mode === 'move'
        ? moveRect(drag.startRect, dx, dy)
        : resizeRect(drag.startRect, drag.mode, dx, dy);
    dashboardUIState.setDraft(this.props.service.id, next);
  };

  onPointerUp = () => {
    const { service, stores, actions } = this.props;
    const rect = dashboardUIState.draftRect;
    const moved =
      this.drag &&
      rect &&
      (['x', 'y', 'w', 'h'] as const).some(
        key => rect[key] !== this.drag!.startRect[key],
      );
    if (moved && rect) {
      saveTile(stores!, actions!, service.id, rect);
    }
    this.drag = null;
    dashboardUIState.setDraft(null);
    this.stopListening();
    // Activate only once the pointer is released: activating focuses the
    // service's webview, which blurs the window and would end the drag.
    this.focusService();
  };

  stopListening() {
    document.body.classList.remove(DRAGGING_CLASS);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onPointerUp);
  }

  focusService = () => {
    const { service, actions } = this.props;
    if (!service.isActive) {
      actions!.service.setActive({
        serviceId: service.id,
        keepActiveRoute: true,
      });
    }
  };

  render() {
    const { service, reload, stores, actions, intl } = this.props;
    const isMaximized = dashboardUIState.maximizedId === service.id;
    const isDragging = dashboardUIState.draftId === service.id;
    const name = service.name || service.recipe.name;

    return (
      <>
        <div
          className={classnames('dashboard-tile__header', {
            'is-dragging': isDragging,
          })}
          onPointerDown={event => this.startDrag(event, 'move')}
          onDoubleClick={() => dashboardUIState.toggleMaximized(service.id)}
        >
          <img
            className="dashboard-tile__icon"
            src={service.icon}
            alt=""
            draggable={false}
          />
          <span className="dashboard-tile__title">{name}</span>
          {service.unreadDirectMessageCount > 0 && (
            <span className="dashboard-tile__badge">
              {service.unreadDirectMessageCount}
            </span>
          )}
          <span className="dashboard-tile__actions">
            <button
              type="button"
              title={intl.formatMessage(messages.reload)}
              onPointerDown={event => event.stopPropagation()}
              onClick={reload}
            >
              <Icon icon={mdiReload} size={0.7} />
            </button>
            <button
              type="button"
              title={intl.formatMessage(
                isMaximized ? messages.restore : messages.maximize,
              )}
              onPointerDown={event => event.stopPropagation()}
              onClick={() => dashboardUIState.toggleMaximized(service.id)}
            >
              <Icon
                icon={isMaximized ? mdiArrowCollapse : mdiArrowExpand}
                size={0.7}
              />
            </button>
            <button
              type="button"
              title={intl.formatMessage(messages.hide)}
              onPointerDown={event => event.stopPropagation()}
              onClick={() => hideTile(stores!, actions!, service.id)}
            >
              <Icon icon={mdiEyeOff} size={0.7} />
            </button>
          </span>
        </div>
        {!isMaximized &&
          RESIZE_DIRECTIONS.map(direction => (
            <div
              key={direction}
              className={`dashboard-tile__resize dashboard-tile__resize--${direction}`}
              onPointerDown={event => this.startDrag(event, direction)}
            />
          ))}
      </>
    );
  }
}

export default injectIntl(DashboardTileChrome);
