import { inject, observer } from 'mobx-react';
import ms from 'ms';
import { Component, type ReactElement } from 'react';
import Confetti from 'react-confetti';
import {
  type WrappedComponentProps,
  defineMessages,
  injectIntl,
} from 'react-intl';
import withStyles, { type WithStylesProps } from 'react-jss';
import { Link } from 'react-router-dom';
import type { Actions } from '../../../actions/lib/actions';
import {
  getEffectiveLayout,
  isDashboardModeActive,
  showAllTiles,
} from '../../../features/dashboard';
import { workspaceStore } from '../../../features/workspaces';
import type Service from '../../../models/Service';
import type { RealStores } from '../../../stores';
import Appear from '../../ui/effects/Appear';
import ServiceView from './ServiceView';

const messages = defineMessages({
  getStarted: {
    id: 'services.getStarted',
    defaultMessage: 'Get started',
  },
  login: {
    id: 'services.login',
    defaultMessage: 'Please login to use Ferdium.',
  },
  serverless: {
    id: 'services.serverless',
    defaultMessage: 'Use Ferdium without an Account',
  },
  dashboardEmpty: {
    id: 'services.dashboardEmpty',
    defaultMessage:
      'Every service is hidden from the dashboard. Pick one in the sidebar, or show them all.',
  },
  dashboardShowAll: {
    id: 'services.dashboardShowAll',
    defaultMessage: 'Show all services',
  },
  allPoppedOut: {
    id: 'services.allPoppedOut',
    defaultMessage:
      'Everything here is open in its own window. Close a window to bring its workspace back.',
  },
  serverInfo: {
    id: 'services.serverInfo',
    defaultMessage:
      'Optionally, you can change your Ferdium server by clicking the cog in the bottom left corner. If you are switching over (from one of the hosted servers) to using Ferdium without an account, please be informed that you can export your data from that server and subsequently import it using the Help menu to resurrect all your workspaces and configured services!',
  },
});

const styles = {
  confettiContainer: {
    position: 'absolute',
    width: '100%',
    zIndex: 9999,
    pointerEvents: 'none',
  },
};

interface IProps extends WrappedComponentProps, WithStylesProps<typeof styles> {
  services?: Service[];
  setWebviewReference: () => void;
  detachService: () => void;
  // handleIPCMessage: () => void; // TODO: [TECH DEBT] later check it
  // openWindow: () => void; // TODO: [TECH DEBT] later check it
  reload: (options: { serviceId: string }) => void;
  openSettings: (options: { path: string }) => void;
  update: (options: {
    serviceId: string;
    serviceData: { isEnabled: boolean };
    redirect: boolean;
  }) => void;
  userHasCompletedSignup: boolean;
  isSpellcheckerEnabled: boolean;
  stores?: RealStores;
  actions?: Actions;
}

interface IState {
  showConfetti: boolean;
}

@inject('stores', 'actions')
@observer
class Services extends Component<IProps, IState> {
  confettiTimeout: number | null = null;

  constructor(props: IProps) {
    super(props);

    this.state = {
      showConfetti: true,
    };
  }

  componentDidMount(): void {
    this.confettiTimeout = window.setTimeout(() => {
      this.setState({
        showConfetti: false,
      });
    }, ms('8s'));
  }

  componentWillUnmount(): void {
    if (this.confettiTimeout) {
      clearTimeout(this.confettiTimeout);
    }
  }

  render(): ReactElement {
    const {
      services = [],
      // handleIPCMessage, // TODO: [TECH DEBT] later check it
      setWebviewReference,
      detachService,
      // openWindow, // TODO: [TECH DEBT] later check it
      reload,
      openSettings,
      update,
      userHasCompletedSignup,
      classes,
      isSpellcheckerEnabled,
      intl,
      stores,
      actions,
    } = this.props;

    const showDashboardEmpty =
      !!stores &&
      isDashboardModeActive(stores) &&
      services.length > 0 &&
      Object.keys(getEffectiveLayout(stores)).length === 0;

    const isEverythingPoppedOut =
      services.length === 0 && workspaceStore.poppedOutServiceIds.size > 0;

    const { showConfetti } = this.state;

    return (
      <div className="services">
        {userHasCompletedSignup && (
          <div className={classes.confettiContainer}>
            <Confetti
              width={window.innerWidth}
              height={window.innerHeight}
              numberOfPieces={showConfetti ? 200 : 0}
            />
          </div>
        )}
        {isEverythingPoppedOut && (
          <div className="dashboard-empty">
            <p>{intl.formatMessage(messages.allPoppedOut)}</p>
          </div>
        )}
        {services.length === 0 && !isEverythingPoppedOut && (
          <Appear transitionName="slideUp">
            <div className="services__no-service">
              <img
                src="./assets/images/logo-beard-only.svg"
                alt="Logo"
                style={{ maxHeight: '50vh' }}
              />
              <Appear transitionName="slideUp">
                <Link to="/settings/recipes" className="button">
                  {intl.formatMessage(messages.getStarted)}
                </Link>
              </Appear>
            </div>
          </Appear>
        )}
        {showDashboardEmpty && (
          <div className="dashboard-empty">
            <p>{intl.formatMessage(messages.dashboardEmpty)}</p>
            <button
              type="button"
              className="button"
              onClick={() => showAllTiles(stores!, actions!)}
            >
              {intl.formatMessage(messages.dashboardShowAll)}
            </button>
          </div>
        )}
        {services
          .filter(service => !service.isTodosService)
          .map(service => (
            <ServiceView
              key={service.id}
              service={service}
              // handleIPCMessage={handleIPCMessage} //  TODO: [TECH DEBT][PROPS NOT EXIST IN COMPONENT] later check it
              setWebviewRef={setWebviewReference}
              detachService={detachService}
              // openWindow={openWindow} //  TODO: [TECH DEBT][PROPS NOT EXIST IN COMPONENT] later check it
              reload={() => reload({ serviceId: service.id })}
              edit={() => openSettings({ path: `services/edit/${service.id}` })}
              enable={() =>
                update({
                  serviceId: service.id,
                  serviceData: {
                    isEnabled: true,
                  },
                  redirect: false,
                })
              }
              isSpellcheckerEnabled={isSpellcheckerEnabled}
            />
          ))}
      </div>
    );
  }
}

export default injectIntl(withStyles(styles, { injectTheme: true })(Services));
