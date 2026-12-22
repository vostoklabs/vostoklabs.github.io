// Vostok Labs Hub: the browser half. Every page arrives prerendered (src/site/), with its
// stylesheet linked from index.html; this mounts progressive client controls: the rail theme
// toggle and section spy, zero-jump generator filters, MakerWorld catalogue category tabs,
// synced membership term switches, the lifetime generator dropdown, and the licence finder.

import { BRAND } from '@vostok/brand';
import {
  el,
  installAppButton,
  linkButton,
  resolveTheme,
  searchField,
  segmentedControl,
  selectField,
  themeToggleButton,
} from '@vostok/ui-kit';
import { fmtPrice, live, TOPICS } from './site/content';
import { mediaNode } from './site/blocks';

type Process = 'all' | '3d-print' | 'laser';
type CatCategory = 'all' | 'boxes' | 'fidgets-gifts' | 'desk-home';
type Term = 'month' | 'quarter' | 'year';

function studioStats() {
  return BRAND.stats;
}

function currentSearch(): string {
  return typeof window !== 'undefined' && window.location?.search ? window.location.search : '';
}

function currentPath(): string {
  return typeof window !== 'undefined' && window.location?.pathname ? window.location.pathname : '/';
}

function currentHash(): string {
  return typeof window !== 'undefined' && window.location?.hash ? window.location.hash : '';
}

/** Mounts the light/dark theme toggle in the rail and syncs Generators vs Catalogue active state on `/`. */
export function initRailThemeAndSpy(): void {
  for (const slot of document.querySelectorAll<HTMLElement>('[data-rail-theme]')) {
    slot.replaceChildren(themeToggleButton({ className: 'vl-tool-rail__btn' }));
  }

  const genLink = document.querySelector<HTMLAnchorElement>('a.vl-tool-rail__btn[href="/"]');
  const catLink = document.querySelector<HTMLAnchorElement>('a.vl-tool-rail__btn[href="/#catalogue"]');
  const catalogue = document.querySelector<HTMLElement>('#catalogue');
  if (!genLink || !catLink || !catalogue) return;

  const path = currentPath();
  if (
    path.startsWith('/make/')
    || path.startsWith('/tools/')
    || path.startsWith('/licences/')
    || path.startsWith('/faq/')
    || path.startsWith('/generators/')
  ) {
    return;
  }

  const setActive = (inCatalogue: boolean) => {
    genLink.classList.toggle('is-active', !inCatalogue);
    catLink.classList.toggle('is-active', inCatalogue);
    if (inCatalogue) {
      genLink.removeAttribute('aria-current');
      catLink.setAttribute('aria-current', 'location');
    } else {
      catLink.removeAttribute('aria-current');
      genLink.setAttribute('aria-current', 'page');
    }
  };

  setActive(currentHash() === '#catalogue');

  const scrollToSection = (target: HTMLElement, hash: string) => {
    if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
    const strip = document.querySelector<HTMLElement>('.hub-licence-strip');
    const stripBottom = strip ? Math.max(0, strip.getBoundingClientRect().bottom) : 0;
    const top = Math.max(0, window.scrollY + target.getBoundingClientRect().top - stripBottom - 12);
    if (window.history?.pushState) window.history.pushState(null, '', hash);
    window.scrollTo({ top });
  };

  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href="/#catalogue"], a[href="#catalogue"]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      setActive(true);
      scrollToSection(catalogue, '#catalogue');
    });
  }
  const allGen = document.querySelector<HTMLElement>('#all-generators');
  if (allGen) {
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href="/#all-generators"], a[href="#all-generators"]')) {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        setActive(false);
        scrollToSection(allGen, '#all-generators');
      });
    }
  }
  genLink.addEventListener('click', () => setActive(false));

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', () => setActive(currentHash() === '#catalogue'));
  }

  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setActive(entry.isIntersecting);
        }
      },
      { rootMargin: '-15% 0px -45% 0px', threshold: 0 },
    );
    observer.observe(catalogue);
  }
}

export { initRailThemeAndSpy as railThemeAndSpy };

/** Zero-jump home filter: narrows ONLY `[data-all-card]` inside `[data-all-generators]`, never hiding `#featured` or `#catalogue`. */
export function homeFilter(): void {
  const mount = document.querySelector<HTMLElement>('[data-home-controls]');
  if (!mount) return;
  const scope = document.querySelector<HTMLElement>('[data-all-generators]');
  const cards = [...(scope ?? document).querySelectorAll<HTMLElement>('[data-all-card]')];
  const empty = document.querySelector<HTMLElement>('[data-all-empty]');
  let query = (new URLSearchParams(currentSearch()).get('q') ?? '').trim().toLowerCase();
  let process: Process = 'all';

  const apply = () => {
    let any = false;
    for (const card of cards) {
      const okText = !query || (card.dataset.search ?? '').includes(query);
      const okProcess = process === 'all' || (card.dataset.process ?? '').split(' ').includes(process);
      const shown = okText && okProcess;
      card.hidden = !shown;
      any ||= shown;
    }
    if (scope && cards.length > 0) scope.hidden = !any;
    if (empty) empty.hidden = cards.length === 0 || any;
  };

  mount.replaceChildren(
    segmentedControl<Process>({
      value: 'all',
      fit: 'content',
      ariaLabel: 'Process',
      onChange: (v) => { process = v; apply(); },
      options: [
        { value: 'all', label: 'All' },
        { value: '3d-print', label: '3D print' },
        { value: 'laser', label: 'Laser' },
      ],
    }),
    el('div', { className: 'hub-search' }, [
      searchField({
        label: 'Search generators',
        placeholder: 'Search generators',
        value: query,
        onInput: (v) => { query = v.trim().toLowerCase(); apply(); },
      }),
    ]),
  );
  apply();
}

/** Category filter tabs inside `#catalogue`, filtering `[data-cat-card]` by `dataset.catCategory`. */
export function catalogueSectionFilter(): void {
  const mounts = [...document.querySelectorAll<HTMLElement>('[data-cat-filter]')];
  if (mounts.length === 0) return;
  const stats = studioStats();
  const cards = [...document.querySelectorAll<HTMLElement>('[data-cat-card]')];
  const countNodes = [...document.querySelectorAll<HTMLElement>('[data-cat-count]')];
  const countOf = (cat: Exclude<CatCategory, 'all'>) =>
    cards.filter((c) => c.dataset.catCategory === cat).length;
  const controls: ReturnType<typeof segmentedControl<CatCategory>>[] = [];

  const apply = (category: CatCategory) => {
    let shown = 0;
    for (const card of cards) {
      const visible = category === 'all' || card.dataset.catCategory === category;
      card.hidden = !visible;
      if (visible) shown++;
    }
    for (const node of countNodes) {
      node.textContent = `Showing ${shown} of ${stats.makerworldModels} published models`;
    }
    for (const ctrl of controls) ctrl.setValue(category);
  };

  const options: { value: CatCategory; label: string }[] = [
    { value: 'all', label: `All · ${cards.length}` },
    { value: 'boxes', label: `Boxes & storage · ${countOf('boxes')}` },
    { value: 'fidgets-gifts', label: `Fidgets & gifts · ${countOf('fidgets-gifts')}` },
    { value: 'desk-home', label: `Desk & home · ${countOf('desk-home')}` },
  ];

  for (const mount of mounts) {
    const ctrl = segmentedControl<CatCategory>({
      value: 'all',
      fit: 'content',
      ariaLabel: 'Catalogue category',
      onChange: apply,
      options,
    });
    controls.push(ctrl);
    mount.replaceChildren(ctrl);
  }
  apply('all');
}

/** The `/make/` catalogue page's search, topic switch, and process switch. */
export function catalogueFilter(): void {
  const mount = document.querySelector<HTMLElement>('[data-catalogue-filter]');
  if (!mount) return;
  const cards = [...document.querySelectorAll<HTMLElement>('[data-card]')];
  const shelves = [...document.querySelectorAll<HTMLElement>('.hub-shelf')];
  const empty = document.querySelector<HTMLElement>('[data-empty]');
  let query = (new URLSearchParams(currentSearch()).get('q') ?? '').trim().toLowerCase();
  let topic = 'all';
  let process: Process = 'all';

  const apply = () => {
    for (const card of cards) {
      const okText = !query || (card.dataset.search ?? '').includes(query);
      const okTopic = topic === 'all' || (card.dataset.topics ?? '').split(' ').includes(topic);
      const okProcess = process === 'all' || (card.dataset.process ?? '').split(' ').includes(process);
      card.hidden = !(okText && okTopic && okProcess);
    }
    let any = false;
    for (const shelf of shelves) {
      const shown = shelf.querySelector('[data-card]:not([hidden])') !== null;
      shelf.hidden = !shown;
      any ||= shown;
    }
    if (empty) empty.hidden = any;
  };

  document.querySelector<HTMLElement>('[data-catalogue-search]')?.replaceChildren(searchField({
    label: 'Search generators',
    placeholder: 'Search generators',
    value: query,
    onInput: (v) => { query = v.trim().toLowerCase(); apply(); },
  }));

  const topics = segmentedControl<string>({
    value: 'all',
    fit: 'content',
    ariaLabel: 'Topic',
    onChange: (v) => { topic = v; apply(); },
    options: [{ value: 'all', label: 'All' }, ...TOPICS.map((t) => ({ value: t.id, label: t.name }))],
  });
  const kind = segmentedControl<Process>({
    value: 'all',
    fit: 'content',
    ariaLabel: 'Process',
    onChange: (v) => { process = v; apply(); },
    options: [
      { value: 'all', label: 'All' },
      { value: '3d-print', label: '3D print' },
      { value: 'laser', label: 'Laser' },
    ],
  });
  mount.replaceChildren(
    el('div', { className: 'hub-filter__scroll' }, [topics]),
    el('div', { className: 'hub-filter__scroll' }, [kind]),
  );
  apply();
}

/** Month / quarter / year switch across every `[data-term-switch]` on the page, kept in sync. */
export function termSwitch(): void {
  const mounts = [...document.querySelectorAll<HTMLElement>('[data-term-switch]')];
  if (mounts.length === 0) return;

  const s = BRAND.pricing.subscription;
  const per: Record<Term, string> = {
    month: '/month',
    quarter: '/quarter',
    year: '/year',
  };
  const quarterPct = Math.round((1 - s.quarter / (s.month * 3)) * 100);
  const freeMonths = Math.round((s.month * 12 - s.year) / s.month);
  const notes: Record<Term, string> = {
    month: `${fmtPrice(s.quarter)}/quarter · ${fmtPrice(s.year)}/year · Cancel any time`,
    quarter: `Save ${quarterPct}% · Cancel any time`,
    year: `${freeMonths} months free · Cancel any time`,
  };

  const findContainer = (mount: HTMLElement): HTMLElement | null => {
    let cur: HTMLElement | null = mount.parentElement;
    while (cur && cur !== document.body) {
      if (cur.querySelector('[data-term-price], [data-term-note], .hub-plan__price')) return cur;
      cur = cur.parentElement;
    }
    return null;
  };

  const containers = [...new Set(mounts.map(findContainer).filter((c): c is HTMLElement => c !== null))];
  const switches: ReturnType<typeof segmentedControl<Term>>[] = [];

  const show = (t: Term) => {
    const priceTargets = new Set<HTMLElement>(document.querySelectorAll<HTMLElement>('[data-term-price]'));
    const noteTargets = new Set<HTMLElement>(document.querySelectorAll<HTMLElement>('[data-term-note]'));
    for (const c of containers) {
      const fallbackPrice = c.querySelector<HTMLElement>('[data-term-price], .hub-plan__price');
      if (fallbackPrice) priceTargets.add(fallbackPrice);
      const fallbackNote = c.querySelector<HTMLElement>('[data-term-note], .hub-plan__note');
      if (fallbackNote) noteTargets.add(fallbackNote);
    }
    for (const p of priceTargets) {
      p.replaceChildren(fmtPrice(s[t]), el('span', { text: per[t] }));
    }
    for (const n of noteTargets) {
      n.textContent = notes[t];
    }
    for (const sw of switches) {
      sw.setValue(t);
    }
  };

  for (const mount of mounts) {
    const sw = segmentedControl<Term>({
      value: 'month',
      ariaLabel: 'Billing period',
      onChange: show,
      options: [
        { value: 'month', label: 'Month' },
        { value: 'quarter', label: 'Quarter' },
        { value: 'year', label: 'Year' },
      ],
    });
    switches.push(sw);
    mount.replaceChildren(sw);
  }
  show('month');
}

/** Per-generator dropdown on the Lifetime card, updating `[data-lifetime-cta]` and hiding `[data-lifetime-fallback]`. */
export function lifetimePicker(): void {
  const mounts = [...document.querySelectorAll<HTMLElement>('[data-lifetime-picker]')];
  if (mounts.length === 0) return;

  const items = live.filter((g) => g.lifetimeLicence);
  const first = items[0];
  if (!first) return;

  const l = BRAND.pricing.lifetime;
  const pickers: ReturnType<typeof selectField<string>>[] = [];

  const selectGenerator = (id: string) => {
    const chosen = items.find((g) => g.id === id) ?? first;
    const url = BRAND.urls[chosen.lifetimeLicence!];
    const label = `Buy ${chosen.name} · ${fmtPrice(l.one)}`;
    for (const cta of document.querySelectorAll<HTMLAnchorElement>('[data-lifetime-cta]')) {
      cta.setAttribute('href', url);
      cta.textContent = label;
    }
    for (const fb of document.querySelectorAll<HTMLElement>('[data-lifetime-fallback]')) {
      fb.hidden = true;
    }
    for (const p of pickers) {
      p.setValue(chosen.id);
    }
  };

  for (const mount of mounts) {
    const picker = selectField<string>({
      label: 'Choose generator',
      value: first.id,
      options: items.map((g) => ({ value: g.id, label: g.name })),
      onChange: selectGenerator,
    });
    const nativeSelect = picker.querySelector('select');
    if (nativeSelect && !Object.getOwnPropertyDescriptor(Object.getPrototypeOf(nativeSelect), 'value')?.set) {
      Object.defineProperty(nativeSelect, 'value', {
        configurable: true,
        get: () => {
          const opts = [...nativeSelect.querySelectorAll('option')];
          return (opts.find((o) => o.selected) ?? opts[0])?.getAttribute('value') ?? '';
        },
        set: (next: string) => {
          for (const o of nativeSelect.querySelectorAll('option')) {
            o.selected = o.getAttribute('value') === next;
          }
        },
      });
    }
    pickers.push(picker);
    mount.replaceChildren(picker);
  }
  selectGenerator(first.id);
}

/** Three concise questions pointing to Free, Membership, or Lifetime. */
export function licenceFinder(): void {
  const mount = document.querySelector<HTMLElement>('[data-licence-finder]');
  if (!mount) return;
  const s = BRAND.pricing.subscription;
  const l = BRAND.pricing.lifetime;
  const stats = studioStats();
  const answers: { sell: 'no' | 'yes'; only: 'yes' | 'no'; time: 'short' | 'long' } = {
    sell: 'no',
    only: 'yes',
    time: 'short',
  };

  const result = el('div', { className: 'hub-finder__result', attrs: { 'aria-live': 'polite' } });
  const show = (title: string, text: string, action?: HTMLElement) => {
    result.replaceChildren(
      el('h3', { className: 'hub-finder__title', text: title }),
      el('p', { text }),
      ...(action ? [action] : []),
    );
  };
  const update = () => {
    rows.only.hidden = answers.sell !== 'yes';
    rows.time.hidden = answers.sell !== 'yes';
    if (answers.sell === 'no') {
      return show(
        'Free',
        'Printing for yourself, friends and family is free across every generator and MakerWorld print profile, with every feature.',
      );
    }
    if (answers.only === 'yes' && answers.time === 'long') {
      return show(
        'Lifetime',
        `Pay ${fmtPrice(l.one)} once for one generator, yours forever. Sell physical prints and exported 3MF & SVG files, with studio photos and an offline HTML app included.`,
        linkButton({ label: 'See lifetime licences', href: '#lifetime', emphasis: 'primary' }),
      );
    }
    show(
      'Membership',
      answers.time === 'long'
        ? `Sell physical prints across all ${stats.generators} web generators and ${stats.makerworldModels}+ MakerWorld models, studio photos included, for ${fmtPrice(s.year)}/year (2 months free).`
        : `Sell physical prints across all ${stats.generators} web generators and ${stats.makerworldModels}+ MakerWorld models, studio photos included, from ${fmtPrice(s.month)}/month. Cancel any time.`,
      linkButton({ label: 'See membership', href: '#membership', emphasis: 'primary' }),
    );
  };

  const question = <T extends string>(label: string, options: { value: T; label: string }[], set: (v: T) => void) =>
    segmentedControl<T>({ label, options, value: options[0]!.value, onChange: (v) => { set(v); update(); } });

  const rows = {
    sell: question(
      'Do you sell what you print?',
      [{ value: 'no', label: 'No, it’s for me' }, { value: 'yes', label: 'Yes' }],
      (v) => { answers.sell = v; },
    ),
    only: question(
      'Selling from one generator or the full catalogue?',
      [{ value: 'yes', label: 'One flagship generator' }, { value: 'no', label: 'Multiple generators or MakerWorld models' }],
      (v) => { answers.only = v; },
    ),
    time: question(
      'For how long?',
      [{ value: 'short', label: 'Trying it out' }, { value: 'long', label: 'For years' }],
      (v) => { answers.time = v; },
    ),
  };
  mount.replaceChildren(rows.sell, rows.only, rows.time, result);
  update();
}

/** The product gallery: a strip item swaps the main picture instead of opening its file. */
export function gallery(): void {
  const main = document.querySelector<HTMLElement>('[data-gallery-main]');
  const items = [...document.querySelectorAll<HTMLAnchorElement>('[data-gallery-item]')];
  if (!main || items.length === 0) return;
  for (const item of items) {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      main.replaceChildren(mediaNode({
        type: item.dataset.type === 'video' ? 'video' : 'image',
        src: item.getAttribute('href') ?? '',
        alt: item.getAttribute('aria-label') ?? '',
        poster: item.dataset.poster,
      }));
      for (const other of items) other.removeAttribute('aria-current');
      item.setAttribute('aria-current', 'true');
    });
  }
}

export function initInstallApp(): void {
  document.querySelector('[data-install-app]')?.replaceWith(installAppButton({ block: true }));
}

if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', resolveTheme());
  initRailThemeAndSpy();
  initInstallApp();
  gallery();
  homeFilter();
  catalogueFilter();
  catalogueSectionFilter();
  termSwitch();
  lifetimePicker();
  licenceFinder();
}
