import { ipcRenderer } from 'electron';
import { type Jss, create } from 'jss';
import preset from 'jss-preset-default';
import { Component, type PropsWithChildren, type ReactPortal } from 'react';
import { createPortal } from 'react-dom';
import { JssProvider } from 'react-jss';
import { POPOUT_CLOSE, POPOUT_FRAME_PREFIX } from '../popouts';

const debug = require('../../../preload-safe-debug')(
  'Ferdium:feature:workspaces:popout',
);

/** Styles of the main window, except those that components add themselves. */
const SHARED_STYLES =
  'link[rel="stylesheet"], style:not([data-jss]):not([data-emotion])';

/** Keep the pop-out's stylesheets equal to the main window's. */
function mirrorStyles(target: Document, before: Node): () => void {
  const copies = new Map<Element, Element>();
  const sync = () => {
    const sources = new Set(document.head.querySelectorAll(SHARED_STYLES));
    for (const [source, copy] of copies) {
      if (!sources.has(source)) {
        copy.remove();
        copies.delete(source);
      }
    }
    for (const source of sources) {
      const copy = copies.get(source);
      if (!copy) {
        const added = target.importNode(source, true);
        before.parentNode?.insertBefore(added, before);
        copies.set(source, added);
      } else if (copy.textContent !== source.textContent) {
        copy.textContent = source.textContent;
      }
    }
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(document.head, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return () => observer.disconnect();
}

const ignore = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

/** Theme, dashboard and split mode are classes and data on the body. */
function mirrorBody(target: Document): () => void {
  const { body } = target;
  const sync = () => {
    const names = [...document.body.classList]
      // These belong to a drag inside one window.
      .filter(name => !name.includes('--'));
    body.className = names.join(' ');
    body.dataset.columns = document.body.dataset.columns ?? '';
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'data-columns'],
  });
  return () => observer.disconnect();
}

interface IProps {
  id: string;
  title: string;
  /** Where to open the window; by default where it was last time. */
  position?: { x: number; y: number };
  onBlocked: () => void;
}

interface IState {
  container: HTMLElement | null;
}

/**
 * Renders its children into a window of their own. They stay part of this
 * page, so they share its stores; see src/electron/workspacePopouts.ts for the
 * other half.
 */
class PopoutWindow extends Component<PropsWithChildren<IProps>, IState> {
  view: Window | null = null;

  jss: Jss | null = null;

  disposers: (() => void)[] = [];

  constructor(props: PropsWithChildren<IProps>) {
    super(props);
    this.state = { container: null };
  }

  componentDidMount() {
    const { id, position, onBlocked } = this.props;
    const features = position
      ? `left=${Math.round(position.x)},top=${Math.round(position.y)}`
      : '';
    this.view = window.open(
      'about:blank',
      `${POPOUT_FRAME_PREFIX}${id}`,
      features,
    );
    if (!this.view) {
      debug('Could not open a window for', id);
      onBlocked();
      return;
    }

    const doc = this.view.document;
    // A new window starts out in quirks mode, for lack of a doctype.
    doc.open();
    doc.write('<!DOCTYPE html><html><head></head><body></body></html>');
    doc.close();
    doc.title = this.props.title;

    // Relative URLs (icons, fonts) are relative to the main page.
    const base = doc.createElement('base');
    base.href = document.baseURI;
    const insertionPoint = doc.createComment('component styles');
    doc.head.append(base, insertionPoint);
    this.disposers.push(
      mirrorStyles(doc, insertionPoint),
      mirrorBody(doc),
      this.guardWindow(this.view),
    );
    this.jss = create({
      ...preset(),
      insertionPoint: insertionPoint as unknown as HTMLElement,
    });

    const container = doc.createElement('div');
    container.id = 'root';
    doc.body.append(container);
    // The children can only render once their window is there.
    // eslint-disable-next-line @eslint-react/no-set-state-in-component-did-mount
    this.setState({ container });
  }

  componentDidUpdate() {
    if (this.view && !this.view.closed) {
      this.view.document.title = this.props.title;
    }
  }

  componentWillUnmount() {
    for (const dispose of this.disposers) dispose();
    ipcRenderer.send(POPOUT_CLOSE, this.props.id);
  }

  /** Like app.tsx does for the main window. */
  guardWindow(view: Window): () => void {
    const ignoreNavigationButtons = (event: MouseEvent) => {
      if (event.button === 3 || event.button === 4) ignore(event);
    };
    view.addEventListener('mouseup', ignoreNavigationButtons);
    view.addEventListener('dragover', ignore);
    view.addEventListener('drop', ignore);
    return () => {
      view.removeEventListener('mouseup', ignoreNavigationButtons);
      view.removeEventListener('dragover', ignore);
      view.removeEventListener('drop', ignore);
    };
  }

  render(): ReactPortal | null {
    const { container } = this.state;
    if (!container || !this.jss) return null;
    return createPortal(
      <JssProvider jss={this.jss}>{this.props.children}</JssProvider>,
      container,
    );
  }
}

export default PopoutWindow;
