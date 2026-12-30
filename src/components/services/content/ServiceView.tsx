import classnames from 'classnames';
import { type IReactionDisposer, autorun } from 'mobx';
import { inject, observer } from 'mobx-react';
import { Component } from 'react';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
import TopBarProgress from 'react-topbar-progress-indicator';
import { CUSTOM_WEBSITE_RECIPE_ID } from '../../../config';
import {
  type DashboardStores,
  dashboardUIState,
  getTileRect,
  isDashboardModeActive,
} from '../../../features/dashboard';
import DashboardTileChrome from '../../../features/dashboard/DashboardTileChrome';
import WebControlsScreen from '../../../features/webControls/containers/WebControlsScreen';
import { workspaceStore } from '../../../features/workspaces';
import type ServiceModel from '../../../models/Service';
import type { RealStores } from '../../../stores';
import MediaSource from '../../MediaSource';
import StatusBarTargetUrl from '../../ui/StatusBarTargetUrl';
import WebviewLoader from '../../ui/WebviewLoader';
import ServiceDisabled from './ServiceDisabled';
import ServiceWebview from './ServiceWebview';
import WebviewCrashHandler from './WebviewCrashHandler';
import WebviewErrorHandler from './WebviewErrorHandler';

const messages = defineMessages({
  hibernatingMessage: {
    id: 'service.hibernating.message',
    defaultMessage: 'This service is currently hibernating.',
  },
  hibernatingAction: {
    id: 'service.hibernating.action',
    defaultMessage: 'Try switching services or reloading Ferdium.',
  },
});

interface IProps extends WrappedComponentProps {
  service: ServiceModel;
  setWebviewRef: () => void;
  detachService: () => void;
  reload: () => void;
  edit: () => void;
  enable: () => void;
  /** The popped-out workspace whose window shows this service. */
  popoutId?: string;
  // isActive?: boolean; // TODO: [TECH DEBT][PROP NOT USED IN COMPONENT] check it
  stores?: RealStores;
  isSpellcheckerEnabled: boolean;
}

interface IState {
  forceRepaint: boolean;
  targetUrl: string;
  statusBarVisible: boolean;
}

@inject('stores', 'actions')
@observer
class ServiceView extends Component<IProps, IState> {
  // hibernationTimer = null; // TODO: [TS DEBT] class property not reassigned, need to find its purpose

  autorunDisposer: IReactionDisposer | undefined;

  forceRepaintTimeout: NodeJS.Timeout | undefined;

  /** Selected in the window it is in. */
  get isActive(): boolean {
    const { popoutId, service } = this.props;
    return popoutId === undefined
      ? service.isActive
      : workspaceStore.getPopoutActiveService(popoutId) === service;
  }

  constructor(props: IProps) {
    super(props);

    this.state = {
      forceRepaint: false,
      targetUrl: '',
      statusBarVisible: false,
    };
  }

  componentDidMount() {
    this.autorunDisposer = autorun(() => {
      if (this.isActive) {
        this.setState({ forceRepaint: true });
        this.forceRepaintTimeout = setTimeout(() => {
          this.setState({ forceRepaint: false });
        }, 100);
      }
    });
  }

  componentWillUnmount() {
    this.autorunDisposer!();
    clearTimeout(this.forceRepaintTimeout);
    // clearTimeout(this.hibernationTimer); // TODO: [TS DEBT] class property not reassigned, need to find its purpose
  }

  render() {
    const {
      detachService,
      service,
      setWebviewRef,
      reload,
      edit,
      enable,
      stores,
      isSpellcheckerEnabled,
      popoutId,
      intl,
    } = this.props;
    const { isActive } = this;
    const dashboard: DashboardStores =
      popoutId === undefined
        ? stores!
        : workspaceStore.getPopoutDashboard(popoutId);

    const { navigationBarBehaviour, navigationBarManualActive } =
      stores!.settings.app;

    const showNavBar =
      navigationBarBehaviour === 'always' ||
      (navigationBarBehaviour === 'custom' &&
        service.recipe.id === CUSTOM_WEBSITE_RECIPE_ID) ||
      navigationBarManualActive;

    const isDashboard = isDashboardModeActive(dashboard);
    const tileRect = isDashboard ? getTileRect(dashboard, service.id) : null;
    const isOnDashboard = tileRect !== null;
    // In dashboard mode every visible tile behaves like the active service.
    const isShown = isActive || isOnDashboard;

    const webviewClasses = classnames({
      services__webview: true,
      'services__webview-wrapper': true,
      'services__webview-wrapper--with-navbar': showNavBar,
      'is-active': isActive,
      'services__webview--force-repaint': this.state.forceRepaint,
      'dashboard-tile': isDashboard,
      'dashboard-tile--hidden': isDashboard && !isOnDashboard,
      'dashboard-tile--maximized': dashboardUIState.isMaximized(
        service.id,
        dashboard.layoutKey,
      ),
      'dashboard-tile--dragging': dashboardUIState.draftId === service.id,
    });

    const wrapperStyle = tileRect
      ? {
          order: service.order,
          left: `${tileRect.x * 100}%`,
          top: `${tileRect.y * 100}%`,
          width: `${tileRect.w * 100}%`,
          height: `${tileRect.h * 100}%`,
        }
      : { order: service.order };

    const statusBar = this.state.statusBarVisible ? (
      <StatusBarTargetUrl text={this.state.targetUrl} />
    ) : null;

    return (
      <div
        className={webviewClasses}
        data-name={service.name}
        style={wrapperStyle}
      >
        {isOnDashboard && (
          <DashboardTileChrome
            service={service}
            reload={reload}
            isActive={isActive}
            dashboard={dashboard}
          />
        )}
        {isShown && service.isEnabled && (
          <>
            {service.hasCrashed && (
              <WebviewCrashHandler
                name={service.recipe.name}
                // webview={service.webview} // TODO: [TECH DEBT][PROPS NOT EXIST IN COMPONENT] check it
                reload={reload}
              />
            )}
            {service.isEnabled &&
              service.isLoading &&
              service.isFirstLoad &&
              !service.isHibernating &&
              !service.isServiceAccessRestricted && (
                <WebviewLoader loaded={false} name={service.name} />
              )}
            {service.isProgressbarEnabled &&
              service.isLoadingPage &&
              !service.isFirstLoad && <TopBarProgress />}
            {service.isError && (
              <WebviewErrorHandler
                name={service.recipe.name}
                errorMessage={service.errorMessage}
                reload={reload}
                edit={edit}
              />
            )}
          </>
        )}
        {service.isEnabled ? (
          // eslint-disable-next-line react/jsx-no-useless-fragment
          <>
            {service.isHibernating ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  textAlign: 'center',
                }}
              >
                <span
                  role="img"
                  aria-label="Sleeping Emoji"
                  style={{ fontSize: 42 }}
                >
                  😴
                </span>
                <br />
                <br />
                {intl.formatMessage(messages.hibernatingMessage)}
                <br />
                {intl.formatMessage(messages.hibernatingAction)}
              </div>
            ) : (
              <>
                {showNavBar && <WebControlsScreen service={service} />}
                <MediaSource service={service} />
                <ServiceWebview
                  service={service}
                  setWebviewReference={setWebviewRef}
                  detachService={detachService}
                  isSpellcheckerEnabled={isSpellcheckerEnabled}
                  stores={stores}
                />
              </>
            )}
          </>
        ) : (
          // eslint-disable-next-line react/jsx-no-useless-fragment
          <>
            {isShown && (
              <ServiceDisabled
                name={service.name === '' ? service.recipe.name : service.name}
                // webview={service.webview} // TODO: [TECH DEBT][PROPS NOT EXIST IN COMPONENT] check it
                enable={enable}
              />
            )}
          </>
        )}
        {statusBar}
      </div>
    );
  }
}

export default injectIntl(ServiceView);
