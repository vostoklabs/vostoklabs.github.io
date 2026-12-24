import { BRAND } from '@vostok/brand';
import { el } from '../dom';
import { isDesktop, noopHandle, renderNothing } from '../host-env';
import { ICONS, svgEl } from '../icons';
import { button, iconButton, linkButton } from './button';
import { holdModal } from './modal';

const fmt = (n: number) => `$${n.toLocaleString('en-US')}`;

export interface LicenseModalOptions {
  /** Status heading at the top, e.g. 'Download started'. Pass null to hide (topbar trigger). */
  badge?: string | null;
  /** Checkout URL of this generator's own lifetime licence. Leave it out when the generator sells
   *  none: the membership is then the only offer. */
  lifetimeHref?: string;
  onClose?: () => void;
}

const SUBSCRIPTION_TERMS: readonly string[] = [
  'Sell physical prints',
  'All 15+ generators',
  'Studio shop photos',
  'Cancel any time',
];

const LIFETIME_TERMS: readonly string[] = [
  'Sell physical prints',
  'Sell digital files',
  'Studio shop photos',
  'No subscription',
  'No credit required',
];

const STATUS_CHECK_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + 'stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<polyline points="20 6 9 17 4 12"/></svg>';

function tierTermsList(items: readonly string[]): HTMLElement {
  const ul = el('ul', { className: 'vl-license-tier__list' });
  for (const text of items) {
    ul.append(
      el('li', undefined, [
        el('span', { className: 'vl-license-tier__dot' }),
        el('span', { text }),
      ]),
    );
  }
  return ul;
}

/** The post-download license modal: harmonious Download started + Free for personal prints
 *  confirmation header, short direct commercial prompt, the All-catalog membership (MakerWorld or
 *  Buy Me a Coffee), beside it the lifetime licence of a generator that sells one, and a clean
 *  dismiss footer. */
export function openLicenseModal(opts: LicenseModalOptions = {}): { close(): void } {
  if (isDesktop()) return noopHandle();
  const s = BRAND.pricing.subscription;
  const l = BRAND.pricing.lifetime;
  let release = (): void => {};

  const statusText = opts.badge === null
    ? null
    : (opts.badge ?? 'Download started').replace(/^[✓✔]\s*/, '');

  const headerBlock = statusText
    ? el('div', { className: 'vl-license-header' }, [
        el('div', { className: 'vl-license-header__icon' }, [svgEl(STATUS_CHECK_SVG)]),
        el('div', { className: 'vl-license-header__copy' }, [
          el('h2', { className: 'vl-license-header__title', text: statusText }),
          el('p', { className: 'vl-license-header__sub', text: 'Free for personal prints' }),
        ]),
      ])
    : el('div', { className: 'vl-license-header' }, [
        el('div', { className: 'vl-license-header__copy' }, [
          el('h2', { className: 'vl-license-header__title', text: 'Free for personal prints' }),
        ]),
      ]);

  const subTier = el('div', { className: 'vl-license-tier' }, [
    el('div', { className: 'vl-license-tier__name', text: 'All-catalog membership' }),
    el('div', { className: 'vl-license-tier__price' }, [
      el('span', { className: 'vl-license-tier__amount', text: fmt(s.month) }),
      el('span', { className: 'vl-license-tier__unit', text: '/ month' }),
    ]),
    tierTermsList(SUBSCRIPTION_TERMS),
    el('div', { className: 'vl-license-tier__actions' }, [
      linkButton({
        label: 'Join on MakerWorld',
        href: BRAND.urls.mwCommercial,
        emphasis: 'primary',
        block: true,
        external: true,
      }),
      linkButton({
        label: 'Join on Buy Me a Coffee',
        href: BRAND.urls.buyMeACoffeeMembership,
        emphasis: 'secondary',
        block: true,
        external: true,
      }),
    ]),
  ]);

  const lifetimeTier = opts.lifetimeHref && el('div', { className: 'vl-license-tier vl-license-tier--featured' }, [
    el('div', { className: 'vl-license-tier__name', text: 'Lifetime licence' }),
    el('div', { className: 'vl-license-tier__price' }, [
      el('span', { className: 'vl-license-tier__amount', text: fmt(l.one) }),
      el('span', { className: 'vl-license-tier__unit', text: 'once' }),
    ]),
    tierTermsList(LIFETIME_TERMS),
    el('div', { className: 'vl-license-tier__actions' }, [
      linkButton({
        label: 'Buy lifetime licence',
        href: opts.lifetimeHref,
        emphasis: 'cta',
        block: true,
        external: true,
      }),
    ]),
  ]);

  const card = el(
    'div',
    {
      className: 'vl-card vl-license-card',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Commercial licence' },
    },
  );

  const overlay = el('div', { className: 'vl-overlay' }, [card]);
  const handle = {
    close() {
      overlay.remove();
      release();
      opts.onClose?.();
    },
  };

  const closeIcon = iconButton({
    icon: ICONS.close,
    label: 'Close',
    emphasis: 'secondary',
    className: 'vl-license-close',
    onClick: () => handle.close(),
  });

  const gotIt = button({
    label: 'Keep using free',
    emphasis: 'secondary',
    onClick: () => handle.close(),
  });

  card.append(
    el('div', { className: 'vl-license-top' }, [headerBlock, closeIcon]),
    el('div', { className: 'vl-license-divider' }),
    el('p', { className: 'vl-license-prompt', text: 'Want to sell what you make? Get a license:' }),
    lifetimeTier ? el('div', { className: 'vl-license-grid' }, [subTier, lifetimeTier]) : subTier,
    el('div', { className: 'vl-card-actions' }, [gotIt]),
  );

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) handle.close();
  });

  document.body.append(overlay);
  // Focus "Keep using free", not a checkout link: this window opens straight after a download
  // click, and a second Enter must close it rather than open a shop.
  release = holdModal(overlay, { onEscape: () => handle.close(), initialFocus: gotIt });
  return handle;
}

/** Exports on this page so far. In memory on purpose: a new visit gets the full window again. */
let exportsThisPage = 0;

/**
 * Invariant #3 in one call: the full licence window after the first export on this page, the
 * corner reminder after every later one. Call it at the end of every export path.
 */
export function licenseAfterExport(opts: Pick<LicenseModalOptions, 'badge' | 'lifetimeHref'> = {}): void {
  exportsThisPage += 1;
  if (exportsThisPage === 1) openLicenseModal(opts);
  else licenseReminderToast({ lifetimeHref: opts.lifetimeHref });
}

/** How long the corner reminder stays before it takes itself away. */
const REMINDER_MS = 60_000;

/** The one reminder on screen, if any. There is never a second (see below). */
let liveReminder: {
  card: HTMLElement;
  close: () => void;
  restart: () => void;
  setLifetimeHref: (href?: string) => void;
} | null = null;

/**
 * The red-highlighted corner reminder after an export that is not the first of the session.
 *
 * ONE at a time, and it leaves on its own after 60 seconds. A second export while one is up
 * re-arms the timer on the card already there rather than stacking a second card.
 */
export function licenseReminderToast(opts: { lifetimeHref?: string } = {}): { close(): void } {
  if (isDesktop()) return noopHandle();
  if (liveReminder) {
    liveReminder.setLifetimeHref(opts.lifetimeHref);
    liveReminder.restart();
    return { close: liveReminder.close };
  }
  const s = BRAND.pricing.subscription;
  const l = BRAND.pricing.lifetime;
  let currentLifetimeHref: string | undefined;

  const closeBtn = el('button', {
    className: 'vl-license-toast-x',
    text: '×',
    attrs: { type: 'button', 'aria-label': 'Dismiss' },
  });

  const head = el('div', { className: 'vl-license-toast-head' }, [
    el('div', { className: 'vl-license-toast-status' }, [
      svgEl(STATUS_CHECK_SVG),
      el('span', { className: 'vl-license-toast-title', text: 'Download started' }),
    ]),
    closeBtn,
  ]);

  // The lifetime price shows only while the newest download came from a generator that sells one.
  const lifetimePrice = [
    el('span', { className: 'vl-license-toast-sep', text: '·' }),
    el('span', undefined, [
      el('strong', { text: fmt(l.one) }),
      ' lifetime',
    ]),
  ];
  const prices = el('div', { className: 'vl-license-toast-prices' }, [
    el('span', undefined, [
      el('strong', { text: `${fmt(s.month)}/mo` }),
      ' all-catalog',
    ]),
  ]);
  const setLifetimeHref = (href?: string) => {
    currentLifetimeHref = href;
    for (const node of lifetimePrice) node.remove();
    if (href) prices.append(...lifetimePrice);
  };
  setLifetimeHref(opts.lifetimeHref);

  const offer = el('div', { className: 'vl-license-toast-offer' }, [
    el('div', { className: 'vl-license-toast-ask', text: 'Want to sell what you make?' }),
    prices,
  ]);

  const ctaBtn = el('button', {
    className: 'vl-commercial-cta vl-commercial-cta--block',
    text: 'Get commercial license',
    attrs: { type: 'button' },
  });

  const toastCard = el(
    'div',
    { className: 'vl-license-toast', attrs: { role: 'status', 'data-vl-above-modal': '' } },
    [head, offer, ctaBtn],
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(timer);
    if (liveReminder?.card === toastCard) liveReminder = null;
    toastCard.classList.remove('show');
    const drop = () => toastCard.remove();
    toastCard.addEventListener('transitionend', drop, { once: true });
    setTimeout(drop, 1000);
  };
  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(close, REMINDER_MS);
  };

  ctaBtn.addEventListener('click', () => {
    close();
    openCommercialModal({ lifetimeHref: currentLifetimeHref });
  });

  const handle = { close };
  closeBtn.addEventListener('click', close);
  document.body.append(toastCard);
  requestAnimationFrame(() => toastCard.classList.add('show'));
  liveReminder = {
    card: toastCard,
    close,
    restart,
    setLifetimeHref,
  };
  restart();
  return handle;
}

export interface LicenseNudgeOptions {
  /** Shown in the hint, e.g. 'The Clicker Generator'. */
  generatorName?: string;
}

/** Inline hint for export paths: free-tier line + a direct link to the MakerWorld
 *  commercial licence. */
export function licenseNudge(opts: LicenseNudgeOptions = {}): HTMLElement {
  if (isDesktop()) return renderNothing();
  const name = opts.generatorName ?? 'This generator';
  const hint = el('p', { className: 'vl-hint' });
  const link = el('a', {
    className: 'vl-link',
    text: 'Get a commercial license',
    attrs: { href: BRAND.urls.mwCommercial, target: '_blank', rel: 'noopener noreferrer' },
  });
  hint.append(`${name} is free for personal use. Selling prints? `, link, '.');
  return hint;
}

/** Open the license modal without the download status header (topbar / manual trigger). */
export function openCommercialModal(opts: Omit<LicenseModalOptions, 'badge'> = {}): { close(): void } {
  return openLicenseModal({ ...opts, badge: null });
}
