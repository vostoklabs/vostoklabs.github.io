// MakerWorld catalogue highlights and the Commercial Membership unlock block shown on the home
// and catalogue pages. Every external address and price comes from @vostok/brand.

import { BRAND } from '@vostok/brand';
import { el, linkButton } from '@vostok/ui-kit';
import { fmtPrice, live, productPath, registry } from './content';
import { thumbFor } from './pictures';

export type CatalogueCategoryInput = 'boxes' | 'fidgets-gifts' | 'desk-home';

export interface CatalogueModelInput {
  id: string;
  name: string;
  category: CatalogueCategoryInput | string;
  blurb: string;
  thumb: string;
  hoverThumb?: string;
  mwId?: string;
  badge?: string;
  downloads: string;
  prints?: string;
  likes?: string;
  spec: string;
  generatorId?: string;
  generatorLabel?: string;
}

interface BrandStatsShape {
  generators: number;
  makerworldModels: string;
  makerworldSplit: string;
  printProfiles: string;
  totalDownloads: string;
  boxSeriesDownloads: string;
}

const FALLBACK_STATS: BrandStatsShape = {
  generators: 15,
  makerworldModels: '107',
  makerworldSplit: '95 3D · 12 Laser',
  printProfiles: '180',
  totalDownloads: '100k+',
  boxSeriesDownloads: '50k+',
};

function brandStats(): BrandStatsShape {
  return (BRAND as unknown as { stats?: BrandStatsShape }).stats ?? FALLBACK_STATS;
}

function makerworldModelBase(): string {
  const urls = BRAND.urls as Record<string, string>;
  return urls.makerworldModel ?? BRAND.urls.clickerListing.replace(/\d+$/, '');
}

const defaultCatalogueModels = (): CatalogueModelInput[] =>
  (registry as unknown as { catalogueModels?: CatalogueModelInput[] }).catalogueModels ?? [];

/** Direct MakerWorld listing URL when a numeric model id is recorded, else the studio profile. */
export function catalogueHref(m: CatalogueModelInput): string {
  return m.mwId ? `${makerworldModelBase()}${m.mwId}` : BRAND.urls.makerworld;
}

/** One MakerWorld highlight card: photo stage, tabular traction bar, description, optional
 *  live-generator bridge, and technical spec footer. Built as an <article> with sibling links so
 *  anchors never nest. */
export function catalogueCard(m: CatalogueModelInput): HTMLElement {
  const href = catalogueHref(m);
  const targetGen = m.generatorId ? live.find((g) => g.id === m.generatorId) : undefined;

  const mediaChildren: HTMLElement[] = [
    el('img', {
      className: 'hub-thumb hub-cat-card__img',
      attrs: { src: thumbFor(m.thumb), alt: '', loading: 'lazy', width: '800', height: '600' },
    }),
  ];
  if (m.hoverThumb) {
    mediaChildren.push(el('img', {
      className: 'hub-thumb hub-cat-card__img hub-cat-card__img--alt',
      attrs: { src: thumbFor(m.hoverThumb), alt: '', loading: 'lazy', width: '800', height: '600' },
    }));
  }
  if (m.badge) {
    mediaChildren.push(el('span', { className: 'hub-cat-card__badge', text: m.badge }));
  }
  mediaChildren.push(el('span', { className: 'hub-cat-card__ext', text: '↗' }));

  const statItems: HTMLElement[] = [
    el('span', { className: 'hub-cat-card__stat hub-cat-card__stat--primary', text: `↓ ${m.downloads}` }),
  ];
  if (m.prints) statItems.push(el('span', { className: 'hub-cat-card__stat', text: `${m.prints} prints` }));
  if (m.likes) statItems.push(el('span', { className: 'hub-cat-card__stat', text: `♥ ${m.likes}` }));

  const bodyItems: HTMLElement[] = [
    el('h3', { className: 'hub-cat-card__name' }, [
      el('a', {
        className: 'hub-cat-card__link',
        text: m.name,
        attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
      }),
    ]),
    el('p', { className: 'hub-cat-card__blurb', text: m.blurb, attrs: { title: m.blurb } }),
  ];
  if (targetGen) {
    bodyItems.push(el('a', {
      className: 'hub-cat-card__bridge',
      text: `${m.generatorLabel ?? `Customise in ${targetGen.name}`} →`,
      attrs: { href: productPath(targetGen) },
    }));
  }
  bodyItems.push(el('div', { className: 'hub-cat-card__foot' }, [
    el('span', { className: 'hub-cat-card__spec', text: m.spec }),
    el('a', {
      className: 'hub-cat-card__go',
      text: 'MakerWorld ↗',
      attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
    }),
  ]));

  return el('article', {
    className: 'hub-cat-card',
    attrs: {
      'data-cat-card': '',
      'data-cat-category': m.category,
    },
  }, [
    el('a', {
      className: 'hub-cat-card__media',
      attrs: { href, target: '_blank', rel: 'noopener noreferrer', tabindex: '-1', 'aria-hidden': 'true' },
    }, mediaChildren),
    el('div', { className: 'hub-cat-card__stats' }, statItems),
    el('div', { className: 'hub-cat-card__body' }, bodyItems),
  ]);
}

/** Commercial Membership value showcase + interactive term switch mount and Lifetime companion bar. */
export function membershipUnlockCard(): HTMLElement {
  const stats = brandStats();
  const s = BRAND.pricing.subscription;
  const l = BRAND.pricing.lifetime;

  const pillars: [string, string][] = [
    [
      `Full MakerWorld catalogue (${stats.makerworldModels} models)`,
      `Every ready-to-print & parametric listing across ${stats.printProfiles} print profiles.`,
    ],
    [
      `All ${stats.generators} browser generators`,
      'Take custom client orders for names, logos, keycaps, signs & sized boxes.',
    ],
    [
      'Official studio listing photos',
      'Use Vostok Labs product photos, renders & descriptions in your shop listings.',
    ],
    [
      'New releases & zero attribution',
      'Covered day one on Etsy, Shopify, eBay, Amazon Handmade & craft markets.',
    ],
  ];

  return el('div', { className: 'hub-membership-card' }, [
    el('div', { className: 'hub-membership-card__main' }, [
      el('div', { className: 'hub-membership-card__copy' }, [
        el('p', {
          className: 'vl-label hub-membership-card__eyebrow',
          text: 'Commercial Membership · What You Unlock',
        }),
        el('h3', {
          className: 'hub-membership-card__title',
          text: `Sell physical prints of all ${stats.makerworldModels}+ MakerWorld models — plus unlimited outputs from all ${stats.generators} Vostok generators.`,
        }),
        el('div', { className: 'hub-pillars' }, pillars.map(([title, text]) =>
          el('div', { className: 'hub-pillar' }, [
            el('p', { className: 'hub-pillar__title', text: title }),
            el('p', { className: 'hub-pillar__text', text }),
          ]))),
      ]),
      el('div', { className: 'hub-membership-card__checkout' }, [
        el('div', { attrs: { 'data-term-switch': '' } }),
        el('p', { className: 'hub-membership-card__price', attrs: { 'data-term-price': '' } }, [
          fmtPrice(s.month),
          el('span', { text: '/month' }),
        ]),
        el('p', {
          className: 'hub-membership-card__note',
          attrs: { 'data-term-note': '' },
          text: `${fmtPrice(s.quarter)}/quarter or ${fmtPrice(s.year)}/year · Cancel any time`,
        }),
        el('div', { className: 'hub-membership-card__actions' }, [
          linkButton({ label: 'Join on MakerWorld', href: BRAND.urls.mwCommercial, emphasis: 'cta', block: true, external: true }),
          linkButton({ label: 'Join on Buy Me a Coffee', href: BRAND.urls.buyMeACoffeeMembership, emphasis: 'secondary', block: true, external: true }),
        ]),
      ]),
    ]),
    el('div', { className: 'hub-membership-card__foot' }, [
      el('p', { className: 'hub-membership-card__lifetime' }, [
        'Only selling from one generator? ',
        el('strong', { text: `Lifetime licences (${fmtPrice(l.one)} once)` }),
        ' cover physical prints, generated digital 3MF/SVG files, and include an offline single-file HTML generator copy.',
      ]),
      el('div', { className: 'hub-membership-card__links' }, [
        el('a', {
          className: 'hub-section__more',
          text: 'Full MakerWorld profile ↗',
          attrs: { href: BRAND.urls.makerworld, target: '_blank', rel: 'noopener noreferrer' },
        }),
        linkButton({ label: 'Compare all licences', href: '/licences/' }),
      ]),
    ]),
  ]);
}

/** Category filter toolbar, 3-column MakerWorld highlight grid, and Membership unlock card. */
export function catalogueShowcase(models: CatalogueModelInput[] = defaultCatalogueModels()): HTMLElement {
  const stats = brandStats();
  return el('div', { className: 'hub-cat-showcase' }, [
    el('div', { className: 'hub-cat-toolbar' }, [
      el('div', { className: 'hub-filter__scroll', attrs: { 'data-cat-filter': '' } }),
      el('p', {
        className: 'hub-cat-toolbar__note',
        text: `${stats.makerworldModels} published models · ${stats.printProfiles} print profiles · Free personal prints`,
      }),
    ]),
    el('div', { className: 'hub-grid hub-grid--3' }, models.map(catalogueCard)),
    membershipUnlockCard(),
  ]);
}
