// Licences funnel (/licences/) and full plain-English commercial terms (/licences/terms/).
// Exported as content builders so pages.ts can wire both routes cleanly.

import { BRAND } from '@vostok/brand';
import { el, linkButton } from '@vostok/ui-kit';
import { breadcrumb, faqList, panel, section, supportStrip } from './blocks';
import { fmtPrice, live } from './content';
import { FAQ } from './faq';

const s = BRAND.pricing.subscription;
const l = BRAND.pricing.lifetime;

function studioStats() {
  return BRAND.stats;
}

function termsPath(): string {
  return BRAND.urls.licenseTermsPath;
}

const lifetimeGenerators = () => live.filter((g) => g.lifetimeLicence);

function plan(opts: {
  id: string;
  name: string;
  price: string;
  per?: string;
  note: string;
  slot: HTMLElement;
  points: string[];
  actions: HTMLElement[];
  highlight?: boolean;
  priceAttrs?: Record<string, string>;
  noteAttrs?: Record<string, string>;
}): HTMLElement {
  const price = el(
    'p',
    { className: 'hub-plan__price', ...(opts.priceAttrs ? { attrs: opts.priceAttrs } : {}) },
    [opts.price, ...(opts.per ? [el('span', { text: opts.per })] : [])],
  );
  return el(
    'article',
    { className: `hub-plan${opts.highlight ? ' hub-plan--highlight' : ''}`, attrs: { id: opts.id } },
    [
      el('h2', { className: 'hub-plan__name', text: opts.name }),
      price,
      el('p', { className: 'hub-plan__note', text: opts.note, ...(opts.noteAttrs ? { attrs: opts.noteAttrs } : {}) }),
      el('div', { className: 'hub-plan__slot' }, [opts.slot]),
      el('ul', { className: 'hub-points' }, opts.points.map((p) => el('li', { text: p }))),
      el('div', { className: 'hub-plan__actions' }, opts.actions),
    ],
  );
}

export function compareTable(): HTMLElement {
  const stats = studioStats();
  const rows: [string, string, string, string][] = [
    ['Personal prints', 'Yes', 'Yes', 'Yes'],
    ['Sell physical prints', 'No', 'Yes', 'Yes, forever'],
    ['Sell digital 3MF & SVG', 'No', 'No', 'Yes'],
    ['Offline HTML app', 'Free download', 'Free download', 'Included forever'],
    ['Studio shop photos', 'No', 'Included', 'Included'],
    ['Scope', 'All apps & models', `${stats.generators} apps + ${stats.makerworldModels}+ models`, 'One generator'],
    ['Price', fmtPrice(0), `${fmtPrice(s.month)}/mo · ${fmtPrice(s.quarter)}/qtr · ${fmtPrice(s.year)}/yr`, `${fmtPrice(l.one)} once`],
    ['Checkout', 'No sign-up', 'MakerWorld · Buy Me a Coffee', 'Buy Me a Coffee'],
  ];
  const head = el('tr', {}, ['', 'Free', 'Membership', 'Lifetime'].map((h) => el('th', { text: h, attrs: { scope: 'col' } })));
  return el('div', { className: 'hub-table-wrap' }, [
    el('table', { className: 'hub-table' }, [
      el('thead', {}, [head]),
      el('tbody', {}, rows.map(([label, ...cells]) =>
        el('tr', {}, [el('th', { text: label, attrs: { scope: 'row' } }), ...cells.map((c) => el('td', { text: c }))]))),
    ]),
  ]);
}

export function licencesPageContent(): HTMLElement[] {
  const stats = studioStats();
  const terms = termsPath();
  const lifetimeItems = lifetimeGenerators();
  const first = lifetimeItems[0];

  const lifetimeActions: HTMLElement[] = [];
  if (first && first.lifetimeLicence) {
    const cta = linkButton({
      label: `Buy ${first.name} · ${fmtPrice(l.one)}`,
      href: BRAND.urls[first.lifetimeLicence],
      emphasis: 'primary',
      external: true,
    });
    cta.setAttribute('data-lifetime-cta', '');
    lifetimeActions.push(cta);
  }
  if (lifetimeItems.length > 0) {
    lifetimeActions.push(
      el('details', { className: 'hub-plan__all-links', attrs: { 'data-lifetime-fallback': '' } }, [
        el('summary', { className: 'hub-plan__all-summary', text: `All ${lifetimeItems.length} generator store links` }),
        el('ul', { className: 'hub-plan__link-list' }, lifetimeItems.map((g) =>
          el('li', {}, [
            el('a', {
              className: 'hub-plan__store-link',
              text: `${g.name} · ${fmtPrice(l.one)} ↗`,
              attrs: {
                href: BRAND.urls[g.lifetimeLicence!],
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            }),
          ]))),
      ]),
    );
  }

  return [
    section({
      title: 'Licences',
      level: 'h1',
      lead: 'Free for personal prints. Get a licence to sell what you make.',
      more: ['Licence terms →', terms],
    }, [
      el('div', { className: 'hub-plans' }, [
        plan({
          id: 'free',
          name: 'Free',
          price: fmtPrice(0),
          note: 'Personal prints & gifts',
          slot: el('p', {
            className: 'hub-plan__slot-note',
            text: 'All generators & models · No sign-up',
          }),
          points: [
            `All ${stats.generators}+ generators`,
            `All ${stats.makerworldModels}+ models`,
            'No account required',
            'No watermark',
          ],
          actions: [linkButton({ label: 'Browse generators', href: '/', emphasis: 'plain' })],
        }),
        plan({
          id: 'membership',
          name: 'Membership',
          price: fmtPrice(s.month),
          per: '/month',
          highlight: true,
          note: `${fmtPrice(s.quarter)}/quarter · ${fmtPrice(s.year)}/year · Cancel any time`,
          priceAttrs: { 'data-term-price': '' },
          noteAttrs: { 'data-term-note': '' },
          slot: el('div', { attrs: { 'data-term-switch': '' } }),
          points: [
            'Sell physical prints',
            `All ${stats.generators} web generators`,
            `All ${stats.makerworldModels}+ MakerWorld models`,
            'Studio shop photos',
            'New releases included',
            'No credit required',
          ],
          actions: [
            linkButton({ label: 'Join on MakerWorld', href: BRAND.urls.mwCommercial, emphasis: 'primary', external: true }),
            linkButton({ label: 'Join on Buy Me a Coffee', href: BRAND.urls.buyMeACoffeeMembership, emphasis: 'plain', external: true }),
          ],
        }),
        plan({
          id: 'lifetime',
          name: 'Lifetime',
          price: fmtPrice(l.one),
          per: ' once',
          note: 'One generator, forever',
          slot: el('div', { attrs: { 'data-lifetime-picker': '' } }),
          points: [
            'Sell physical prints',
            'Sell digital 3MF & SVG',
            'Offline HTML app included',
            'Studio shop photos',
            'No subscription',
            'No credit required',
          ],
          actions: lifetimeActions,
        }),
      ]),
    ]),
    section({ id: 'finder', title: 'Which one do I need?', lead: 'Three questions.' }, [
      el('div', { className: 'hub-finder', attrs: { 'data-licence-finder': '' } }),
    ]),
    section({ title: 'Side by side' }, [
      compareTable(),
      el('p', { className: 'hub-terms-foot' }, [
        el('a', { className: 'hub-section__more', text: 'Licence terms →', attrs: { href: terms } }),
      ]),
    ]),
    section({ title: 'Questions about licences', more: ['All questions', '/faq/'] }, [
      faqList(FAQ.filter((g) => g.id === 'licences'), false),
    ]),
    section({}, [supportStrip()]),
  ];
}

function termCard(opts: {
  id: string;
  title: string;
  meta: string;
  allowed: string[];
  restricted: string[];
}): HTMLElement {
  return el('article', { className: 'hub-term-card', attrs: { id: opts.id } }, [
    el('header', { className: 'hub-term-card__head' }, [
      el('h2', { className: 'hub-term-card__title', text: opts.title }),
      el('p', { className: 'hub-term-card__meta', text: opts.meta }),
    ]),
    el('div', { className: 'hub-term-card__group' }, [
      el('h3', { className: 'vl-label hub-term-card__label', text: 'Allowed' }),
      el('ul', { className: 'hub-points' }, opts.allowed.map((item) => el('li', { text: item }))),
    ]),
    el('div', { className: 'hub-term-card__group hub-term-card__group--ruled' }, [
      el('h3', { className: 'vl-label hub-term-card__label', text: 'Not allowed' }),
      el('ul', { className: 'hub-points' }, opts.restricted.map((item) => el('li', { text: item }))),
    ]),
  ]);
}

export function licenceTermsPageContent(): HTMLElement[] {
  const stats = studioStats();
  const generalRows: [string, string][] = [
    [
      'Personal prints',
      'Free under CC BY-NC-ND 4.0 for personal use and gifts. Commercial plans lift the NonCommercial restriction.',
    ],
    [
      'Your content & IP',
      'You are responsible for rights to any text, logos, or artwork you add. Bundled icons and fonts grant no trademark rights.',
    ],
    [
      'Provenance mark',
      'Exported 3MF and SVG files carry an invisible geometry provenance mark that never shows on prints or limits any feature.',
    ],
  ];

  return [
    section({ className: 'hub-section--crumbs' }, [
      breadcrumb([['Licences', '/licences/'], ['Licence terms']]),
    ]),
    section({
      title: 'Licence terms',
      level: 'h1',
      lead: 'Plain-English rules for selling physical prints and digital files.',
      more: ['Compare plans →', '/licences/'],
    }, [
      el('div', { className: 'hub-terms-grid' }, [
        termCard({
          id: 'membership-terms',
          title: 'Commercial Membership',
          meta: `${fmtPrice(s.month)}/mo · ${fmtPrice(s.quarter)}/quarter · ${fmtPrice(s.year)}/year · All ${stats.generators} generators + ${stats.makerworldModels}+ models`,
          allowed: [
            'Sell unlimited physical 3D prints and laser-cut items',
            `Use official ${BRAND.name} studio photos and descriptions`,
            'Customise size, colour, material, and client personalisation',
            'No credit required · Includes all new releases while active',
          ],
          restricted: [
            'No selling or sharing digital files (3MF, STL, STEP, SVG, DXF)',
            'No injection molding, mass-production castings, or crowdfunding',
            'Selling rights apply while your membership is active',
          ],
        }),
        termCard({
          id: 'lifetime-terms',
          title: 'Per-Generator Lifetime Commercial Licence',
          meta: `${fmtPrice(l.one)} once · One chosen generator, forever`,
          allowed: [
            'Sell unlimited physical prints from that generator forever',
            'Sell custom digital 3MF and SVG files you export',
            'Keep and use the offline single-file HTML generator app',
            `Use official ${BRAND.name} studio photos · No credit required`,
          ],
          restricted: [
            'Covers the single purchased generator only',
            'No reselling or redistributing the generator app, code, or bundled assets',
            'No injection molding, mass-production castings, or crowdfunding',
            'Non-transferable and void if refunded',
          ],
        }),
      ]),
    ]),
    section({}, [
      panel('General rules', [
        el('dl', { className: 'hub-specs' }, generalRows.map(([term, desc]) =>
          el('div', { className: 'hub-specs__row' }, [
            el('dt', { text: term }),
            el('dd', { text: desc }),
          ]))),
      ], { id: 'content-and-provenance' }),
    ]),
    section({}, [supportStrip()]),
  ];
}
