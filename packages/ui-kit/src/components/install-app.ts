import { el } from '../dom';
import { ICONS, svgEl } from '../icons';
import { button, type ButtonEmphasis, type ButtonHandle } from './button';

/** Chrome's and Edge's offer to install the page's app: what `beforeinstallprompt` carries. */
interface InstallOffer extends Event {
  prompt(): Promise<void>;
}

// The browser makes the offer once, often before any button exists, so it is kept from the
// moment the kit loads. It is made only on a page whose manifest makes an app installable and
// only while that app is not installed: the site's installable apps and their hub pages. Dev
// servers, MakerLab, offline copies and the installed app itself never get it.
let offer: InstallOffer | null = null;
const buttons = new Set<HTMLElement>();
const sync = (): void => {
  for (const b of buttons) b.hidden = !offer;
};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // the button asks, not a bar the browser puts up on its own
    offer = e as InstallOffer;
    sync();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    sync();
  });
}

/** The browser's own install dialog. An offer is good for one dialog: the button hides, and
 *  comes back if the browser offers again (after "Cancel", on a later visit). */
function install(): void {
  const o = offer;
  if (!o) return;
  offer = null;
  sync();
  // Refused before any dialog showed (no click behind it): the offer still stands.
  o.prompt().catch(() => {
    offer = o;
    sync();
  });
}

/** Hidden until the browser offers to install, so it is never a button that does nothing. */
function track<T extends HTMLElement>(node: T): T {
  node.hidden = !offer;
  buttons.add(node);
  return node;
}

export interface InstallAppButtonOptions {
  /** Default 'Install app'. */
  label?: string;
  /** Default `plain`. */
  emphasis?: ButtonEmphasis;
  /** Full width, for a panel. */
  block?: boolean;
}

/** "Install app": opens the browser's install dialog for the page's app (its own window and
 *  icon, working offline). Shown only while the browser offers that, so it is hidden in Safari
 *  and Firefox, in an installed app and everywhere the page has no manifest. */
export function installAppButton(opts: InstallAppButtonOptions = {}): ButtonHandle {
  return track(button({
    label: opts.label ?? 'Install app',
    icon: ICONS.download,
    emphasis: opts.emphasis,
    block: opts.block,
    title: 'Its own window and icon, and it works offline',
    onClick: install,
  }));
}

/** The same, in the top bar's look (topbarLinks puts it there). Where the bar is too narrow for
 *  the label on one line it shows the icon alone, so the label is its own span and the tooltip
 *  names the button. */
export function topbarInstallButton(): HTMLButtonElement {
  const b = el('button', {
    className: 'vl-topbar-btn vl-topbar-btn--install',
    attrs: {
      type: 'button',
      'aria-label': 'Install app',
      title: 'Install app: its own window and icon, and it works offline',
    },
  }) as HTMLButtonElement;
  b.append(svgEl(ICONS.download), el('span', { className: 'vl-topbar-btn__label', text: 'Install app' }));
  b.addEventListener('click', install);
  return track(b);
}
