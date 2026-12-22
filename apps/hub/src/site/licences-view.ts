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

export function licenceTermsPageContent(): HTMLElement[] {
  const stats = studioStats();
  return [
    section({ className: 'hub-section--crumbs' }, [
      breadcrumb([['Licences', '/licences/'], ['Commercial licence terms']]),
    ]),
    section({
      title: 'Commercial licence terms',
      level: 'h1',
      lead: `Plain-English terms for ${BRAND.name} Commercial Membership and Per-Generator Lifetime Commercial Licences.`,
    }, [
      el('div', { className: 'hub-terms-stack' }, [
        panel('Commercial Membership', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `An active Commercial Membership (${fmtPrice(s.month)}/month, ${fmtPrice(s.quarter)}/quarter, or ${fmtPrice(s.year)}/year on MakerWorld or Buy Me a Coffee) grants a non-exclusive worldwide licence to make and sell physical prints from all ${stats.generators} ${BRAND.name} generators and ${stats.makerworldModels}+ MakerWorld models while active.`,
            }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Permitted uses' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Sell unlimited physical 3D prints and laser-cut items online or in person.' }),
            el('li', { text: `Use official ${BRAND.name} studio photos, renders, and adapted descriptions in your listings.` }),
            el('li', { text: 'Customise scale, material, colour, or client personalisation with no credit required.' }),
            el('li', { text: 'New generators and MakerWorld models are covered as soon as they launch.' }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Restrictions' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Physical products only: never sell, share, or redistribute digital files (3MF, STL, STEP, SVG, DXF).' }),
            el('li', { text: 'No injection molding, mass-production castings, or crowdfunding without written permission.' }),
            el('li', { text: 'Selling rights apply while your membership is active. Cancel renewals any time.' }),
          ]),
        ], { id: 'membership-terms' }),

        panel('Per-Generator Lifetime Commercial Licence', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `A one-time ${fmtPrice(l.one)} payment on Buy Me a Coffee grants a perpetual, worldwide, non-exclusive commercial licence for one chosen ${BRAND.name} generator, including future updates. Your receipt and PDF licence serve as permanent proof.`,
            }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Permitted uses' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Sell unlimited physical prints or laser-cut items from that generator forever.' }),
            el('li', { text: 'Sell custom digital 3MF and SVG files you export with that generator.' }),
            el('li', { text: `Use official ${BRAND.name} studio photos, renders, and adapted descriptions.` }),
            el('li', { text: 'Keep and use the offline single-file HTML generator app with no credit required.' }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Restrictions' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Covers the single purchased generator only. Do not resell, host, or redistribute the app or its code.' }),
            el('li', { text: 'Do not extract bundled templates, patterns, icons, or fonts as standalone asset packs.' }),
            el('li', { text: 'No injection molding, mass-production castings, or crowdfunding without written permission.' }),
            el('li', { text: 'Non-transferable and void if refunded or charged back.' }),
          ]),
        ], { id: 'lifetime-terms' }),

        panel('Third-Party Content & Provenance Mark', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `Personal prints are free under CC BY-NC-ND 4.0. Commercial plans lift the NonCommercial restriction above and grant no third-party IP rights.`,
            }),
          ]),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'You are responsible for clearing rights to any text, logos, trademarks, or artwork you use.' }),
            el('li', { text: 'Bundled icons and fonts are design conveniences and grant no third-party trademark rights.' }),
            el('li', { text: 'Every exported 3MF and SVG carries an invisible geometry provenance mark identifying the build. It never shows on prints or limits any feature.' }),
          ]),
        ], { id: 'content-and-provenance' }),

        el('div', { className: 'hub-actions hub-terms-actions' }, [
          linkButton({ label: 'Compare licences', href: '/licences/', emphasis: 'primary' }),
          linkButton({ label: 'Common questions', href: '/faq/', emphasis: 'secondary' }),
        ]),
      ]),
    ]),
    section({}, [supportStrip()]),
  ];
}
