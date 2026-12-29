import {
  type BrowserWindow,
  type BrowserWindowConstructorOptions,
  type HandlerDetails,
  type WindowOpenHandlerResponse,
  ipcMain,
  screen,
} from 'electron';
import windowStateKeeper from 'electron-window-state';
import { isWindows } from '../environment';
import { userDataPath } from '../environment-remote';
import {
  POPOUT_CLOSE,
  POPOUT_EVENT,
  POPOUT_FOCUS,
  POPOUT_FRAME_PREFIX,
  type PopoutEvent,
  isInDockZone,
} from '../features/workspaces/popouts';
import { parseWindowFeatures } from './popupWindowOptions';
import isPositionValid from './windowUtils';

const debug = require('../preload-safe-debug')('Ferdium:WorkspacePopouts');

/** Close the window ourselves if the main window does not react in time. */
const DOCK_TIMEOUT = 3000;

interface Params {
  mainWindow: BrowserWindow;
  windowOptions: () => BrowserWindowConstructorOptions;
  isQuitting: () => boolean;
}

/**
 * Windows for workspaces that are popped out of the main window. The main
 * window opens them with window.open() and renders into them, so they share its
 * state; this side owns what only the main process can do: size and position,
 * focus, and what closing the window means.
 */
export default class WorkspacePopouts {
  private windows = new Map<string, BrowserWindow>();

  private states = new Map<string, windowStateKeeper.State>();

  constructor(private params: Params) {
    const { mainWindow } = params;

    ipcMain.on(POPOUT_CLOSE, (_event, id: string) => {
      this.windows.get(String(id))?.destroy();
    });

    ipcMain.on(POPOUT_FOCUS, (_event, id: string) => {
      const window = this.windows.get(String(id));
      if (!window) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    });

    mainWindow.webContents.on('did-create-window', (window, { frameName }) => {
      if (frameName.startsWith(POPOUT_FRAME_PREFIX)) {
        this.manage(frameName.slice(POPOUT_FRAME_PREFIX.length), window);
      }
    });

    // The pop-outs are drawn by the main window's page. Once that page goes
    // away they are dead; it opens them again after it has loaded.
    mainWindow.webContents.on('did-start-navigation', details => {
      if (details.isMainFrame && !details.isSameDocument) this.destroyAll();
    });
    mainWindow.webContents.on('render-process-gone', () => this.destroyAll());
    mainWindow.on('closed', () => this.destroyAll());
    mainWindow.on('focus', () => this.send({ id: '', type: 'main-focus' }));
  }

  /** The answer for window.open(), or null when it is not a pop-out. */
  handleWindowOpen({
    url,
    frameName,
    features,
  }: HandlerDetails): WindowOpenHandlerResponse | null {
    if (url !== 'about:blank' || !frameName.startsWith(POPOUT_FRAME_PREFIX)) {
      return null;
    }
    const id = frameName.slice(POPOUT_FRAME_PREFIX.length);
    const state = windowStateKeeper({
      defaultWidth: 1100,
      defaultHeight: 750,
      path: userDataPath(),
      file: `workspace-window-${id.replaceAll(/[^\w-]/g, '_')}.json`,
    });
    this.states.set(id, state);

    // Dropped somewhere on purpose, otherwise where it was last time.
    const { left, top } = parseWindowFeatures(features);
    const dropped = {
      x: Number.parseInt(left ?? '', 10),
      y: Number.parseInt(top ?? '', 10),
    };
    const position = [dropped, { x: state.x, y: state.y }].find(
      ({ x, y }) => Number.isInteger(x) && Number.isInteger(y),
    );

    return {
      action: 'allow',
      outlivesOpener: false,
      overrideBrowserWindowOptions: {
        ...this.params.windowOptions(),
        ...(position && isPositionValid(position)
          ? position
          : { x: undefined, y: undefined }),
        width: state.width,
        height: state.height,
        minWidth: 400,
        minHeight: 300,
        autoHideMenuBar: true,
      },
    };
  }

  private manage(id: string, window: BrowserWindow) {
    debug('Opened', id);
    this.windows.set(id, window);
    this.states.get(id)?.manage(window);
    this.states.delete(id);

    window.on('focus', () => this.send({ id, type: 'focus' }));
    window.on('blur', () => this.send({ id, type: 'blur' }));

    // Closing the window puts the workspace back into the main window, which
    // then closes this one through POPOUT_CLOSE.
    window.on('close', event => {
      if (this.params.isQuitting()) return;
      event.preventDefault();
      this.send({ id, type: 'dock' });
      setTimeout(() => {
        if (!window.isDestroyed()) window.destroy();
      }, DOCK_TIMEOUT);
    });
    window.on('closed', () => {
      if (this.windows.get(id) === window) this.windows.delete(id);
    });

    // Only Windows reports when the user starts and stops dragging a window by
    // its title bar. Everywhere, the tab inside the window can be dragged back.
    if (isWindows) this.dockWhenDroppedOnTabs(id, window);
  }

  private dockWhenDroppedOnTabs(id: string, window: BrowserWindow) {
    const { mainWindow } = this.params;
    let isOver = false;
    const setOver = (next: boolean) => {
      if (next === isOver) return;
      isOver = next;
      this.send({ id, type: next ? 'drag-over' : 'drag-out' });
    };
    window.on('will-move', () => {
      setOver(
        mainWindow.isVisible() &&
          !mainWindow.isMinimized() &&
          isInDockZone(screen.getCursorScreenPoint(), mainWindow.getBounds()),
      );
    });
    window.on('moved', () => {
      if (!isOver) return;
      setOver(false);
      this.send({ id, type: 'dock' });
    });
  }

  private send(event: PopoutEvent) {
    const { mainWindow } = this.params;
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(POPOUT_EVENT, event);
    }
  }

  private destroyAll() {
    for (const window of this.windows.values()) {
      if (!window.isDestroyed()) window.destroy();
    }
    this.windows.clear();
  }
}
