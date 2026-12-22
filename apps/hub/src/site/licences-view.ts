// Licences funnel (/licences/) and full plain-English commercial terms (/licences/terms/).
// Exported as content builders so pages.ts can wire both routes cleanly.

import { BRAND } from '@vostok/brand';
import { el, linkButton } from '@vostok/ui-kit';
import { breadcrumb, faqList, panel, section, supportStrip } from './blocks';
import { fmtPrice, live, webApps } from './content';
import { FAQ } from './faq';

interface StudioStats {
  generators: number;
  makerworldModels: string;
}

const s = BRAND.pricing.subscription;
const l = BRAND.pricing.lifetime;

function studioStats(): StudioStats {
  const raw = (BRAND as unknown as { stats?: StudioStats }).stats;
  return raw ?? { generators: webApps.length, makerworldModels: '107' };
}

function termsPath(): string {
  return (BRAND.urls as unknown as { licenseTermsPath?: string }).licenseTermsPath ?? '/licences/terms/';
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
    ['Print for yourself', 'Yes', 'Yes', 'Yes'],
    ['Sell physical prints', 'No', 'Yes — unlimited', 'Yes — unlimited, forever'],
    ['Sell generated digital files (3MF / SVG)', 'No', 'No (physical prints only)', 'Yes — files you export'],
    ['Offline single-file HTML generator', 'Free download on app page', 'Free download on app page', 'Included with PDF licence on Buy Me a Coffee'],
    ['Official studio photos & descriptions', '—', 'Included for your listings', 'Included for your listings'],
    ['Covers', 'Every generator & model', `All ${stats.generators} generators + ${stats.makerworldModels}+ MakerWorld models`, 'One chosen generator (incl. updates)'],
    ['You pay', 'Nothing', `${fmtPrice(s.month)}/mo, ${fmtPrice(s.quarter)}/quarter or ${fmtPrice(s.year)}/year`, `${fmtPrice(l.one)} once, per generator`],
    ['Where', 'Nothing to buy', 'MakerWorld or Buy Me a Coffee', 'Buy Me a Coffee'],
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
      label: `Buy ${first.name} licence · ${fmtPrice(l.one)}`,
      href: BRAND.urls[first.lifetimeLicence],
      emphasis: 'primary',
      block: true,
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
      lead: 'Printing for yourself is free, with every feature. Selling physical prints or generated files needs a commercial licence.',
      more: ['Full commercial licence terms →', terms],
    }, [
      el('div', { className: 'hub-plans' }, [
        plan({
          id: 'free',
          name: 'Free',
          price: fmtPrice(0),
          note: 'For you, your friends, your home.',
          slot: el('p', {
            className: 'hub-plan__slot-note',
            text: 'Every web generator & MakerWorld print profile — no sign-up.',
          }),
          points: [
            'Every generator, every feature',
            'No watermark, no account',
            'Print as many as you like for personal use',
          ],
          actions: [linkButton({ label: 'Browse generators', href: '/', emphasis: 'secondary', block: true })],
        }),
        plan({
          id: 'membership',
          name: 'Membership',
          price: fmtPrice(s.month),
          per: '/month',
          highlight: true,
          note: `${fmtPrice(s.quarter)}/quarter or ${fmtPrice(s.year)}/year · Cancel any time`,
          priceAttrs: { 'data-term-price': '' },
          noteAttrs: { 'data-term-note': '' },
          slot: el('div', { attrs: { 'data-term-switch': '' } }),
          points: [
            `Sell physical prints from all ${stats.generators} web generators`,
            `Sell prints across all ${stats.makerworldModels}+ MakerWorld models`,
            'Official Vostok Labs studio photos & descriptions for your shop',
            'New generators & models included automatically · Cancel any time',
          ],
          actions: [
            linkButton({ label: 'Join on MakerWorld', href: BRAND.urls.mwCommercial, emphasis: 'cta', block: true, external: true }),
            linkButton({ label: 'Join on Buy Me a Coffee', href: BRAND.urls.buyMeACoffeeMembership, emphasis: 'secondary', block: true, external: true }),
          ],
        }),
        plan({
          id: 'lifetime',
          name: 'Lifetime',
          price: fmtPrice(l.one),
          per: ' once',
          note: 'Per generator, yours forever.',
          slot: el('div', { attrs: { 'data-lifetime-picker': '' } }),
          points: [
            'Sell physical prints forever — one payment, no subscription',
            'Sell the digital 3MF & SVG files you generate and export',
            'Own offline single-file HTML copy of the generator included',
            'Official studio listing photos + instant PDF licence document',
            'No credit or attribution required',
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
        el('a', { className: 'hub-section__more', text: 'Read full commercial licence terms →', attrs: { href: terms } }),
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
      lead: `Plain-English terms for the ${BRAND.name} Commercial Membership and Per-Generator Lifetime Commercial Licences.`,
    }, [
      el('div', { className: 'hub-terms-stack' }, [
        panel('Commercial Membership', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `An active Commercial Membership (${fmtPrice(s.month)}/month, ${fmtPrice(s.quarter)}/quarter, or ${fmtPrice(s.year)}/year on MakerWorld or Buy Me a Coffee) grants you a non-exclusive worldwide licence to manufacture, advertise, and sell physical products made from all eligible original ${BRAND.name} MakerWorld models (${stats.makerworldModels}+ models) and all ${stats.generators} ${BRAND.name} web generators while your membership remains active.`,
            }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Permitted uses' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Sell unlimited physical 3D prints and laser-cut products across Etsy, eBay, Amazon Handmade, Shopify, craft fairs, local markets, retail stores, and your own website.' }),
            el('li', { text: `Use official ${BRAND.name} product photos, studio renders, and adapted product descriptions in your shop listings.` }),
            el('li', { text: 'Print or cut in any scale, material, filament colour, or customer-specific personalisation, with zero credit or attribution required.' }),
            el('li', { text: 'New web generators and new MakerWorld releases are covered automatically as soon as they publish.' }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Restrictions' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Physical prints only: you may not sell, share, redistribute, or upload digital model or cut files (3MF, STL, STEP, SVG, DXF) or modified digital versions.' }),
            el('li', { text: 'No mass-production molds, castings, injection molding, or crowdfunding campaigns without prior written permission.' }),
            el('li', { text: 'Commercial manufacturing, advertising, and selling rights apply while your membership is active; you may cancel future renewals at any time.' }),
          ]),
        ], { id: 'membership-terms' }),

        panel('Per-Generator Lifetime Commercial Licence', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `A one-time payment of ${fmtPrice(l.one)} on Buy Me a Coffee grants you a perpetual, worldwide, non-exclusive commercial licence for the single named ${BRAND.name} generator you purchased, including future updates to that generator. These terms together with your Buy Me a Coffee receipt (and the included PDF licence document) serve as your permanent proof of licence.`,
            }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Permitted uses' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Manufacture and sell unlimited physical 3D prints or laser-cut products made with the licensed generator forever, with no subscription.' }),
            el('li', { text: 'Sell the custom digital 3MF and SVG files that you generate and export with that generator (including bespoke client files and digital shop downloads).' }),
            el('li', { text: `Use official ${BRAND.name} studio listing photos, renders, and adapted descriptions in your product listings.` }),
            el('li', { text: 'Keep and use the standalone offline single-file HTML copy of the generator, with no credit or attribution required.' }),
          ]),
          el('h3', { className: 'hub-terms-subhead', text: 'Restrictions' }),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'Covers the single purchased generator only; it does not grant rights to resell, host, or redistribute the generator app itself or its source code.' }),
            el('li', { text: 'You may not extract or repackage bundled templates, patterns, symbols, icons, or fonts as standalone digital asset packs.' }),
            el('li', { text: 'No injection molding, mass-production castings, or crowdfunding campaigns without prior written permission.' }),
            el('li', { text: 'Non-transferable and automatically void if the payment is refunded or charged back.' }),
          ]),
        ], { id: 'lifetime-terms' }),

        panel('Third-Party Content & Provenance Mark', [
          el('div', { className: 'hub-prose' }, [
            el('p', {
              text: `Personal, non-commercial use of every ${BRAND.name} web generator and MakerWorld print profile is free under CC BY-NC-ND 4.0 with every feature unlocked. Commercial plans lift the NonCommercial restriction under the scope above and grant zero rights in third-party intellectual property.`,
            }),
          ]),
          el('ul', { className: 'hub-points' }, [
            el('li', { text: 'You are solely responsible for holding or clearing the rights to any text, logos, brand names, characters, trademarks, or artwork you supply to a generator or display in your shop.' }),
            el('li', { text: 'Bundled symbols, icons, and fonts are provided as design conveniences inside the generators and do not grant third-party trademark rights.' }),
            el('li', { text: 'Invisible geometry provenance mark: every exported 3MF and SVG file carries an invisible geometric provenance mark identifying the generator build. It never shows on a physical print, adds no visible watermark, and never locks or limits any feature.' }),
          ]),
        ], { id: 'content-and-provenance' }),

        el('div', { className: 'hub-actions hub-terms-actions' }, [
          linkButton({ label: 'Choose a commercial plan', href: '/licences/', emphasis: 'primary' }),
          linkButton({ label: 'Read common questions', href: '/faq/', emphasis: 'secondary' }),
        ]),
      ]),
    ]),
    section({}, [supportStrip()]),
  ];
}
