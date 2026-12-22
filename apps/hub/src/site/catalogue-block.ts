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
  blurb?: string;
  thumb: string;
  hoverThumb?: string;
  mwId?: string;
  badge?: string;
  downloads: string;
  prints?: string;
  likes?: string;
  spec?: string;
  generatorId?: string;
  generatorLabel?: string;
}

function brandStats() {
  return BRAND.stats;
}

function makerworldModelBase(): string {
  return BRAND.urls.makerworldModel;
}

const defaultCatalogueModels = (): CatalogueModelInput[] =>
  (registry as unknown as { catalogueModels?: CatalogueModelInput[] }).catalogueModels ?? [];

/** Direct MakerWorld listing URL when a numeric model id is recorded, else the studio profile. */
export function catalogueHref(m: CatalogueModelInput): string {
  return m.mwId ? `${makerworldModelBase()}${m.mwId}` : BRAND.urls.makerworld;
}

/** One MakerWorld highlight card: clean studio photo stage, bold title, 3-column tabular stats,
 *  and aligned footer row with optional generator bridge and MakerWorld link. */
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

  const statCell = (value: string, label: string) =>
    el('div', { className: 'hub-cat-card__stat' }, [
      el('strong', { className: 'hub-cat-card__stat-num', text: value }),
      el('span', { className: 'hub-cat-card__stat-label', text: label }),
    ]);

  const statItems: HTMLElement[] = [statCell(m.downloads, 'Downloads')];
  if (m.prints) statItems.push(statCell(m.prints, 'Prints'));
  if (m.likes) statItems.push(statCell(m.likes, 'Likes'));

  const footItems: HTMLElement[] = [];
  if (targetGen) {
    const bridgeLabel = (m.generatorLabel ?? targetGen.name).replace(/\s*→$/, '');
    footItems.push(el('a', {
      className: 'hub-cat-card__bridge',
      text: `${bridgeLabel} →`,
      attrs: { href: productPath(targetGen) },
    }));
  }
  footItems.push(el('a', {
    className: 'hub-cat-card__go',
    text: 'MakerWorld ↗',
    attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
  }));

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
    el('div', { className: 'hub-cat-card__body' }, [
      el('h3', { className: 'hub-cat-card__name' }, [
        el('a', {
          className: 'hub-cat-card__link',
          text: m.name,
          attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
        }),
      ]),
      el('div', { className: 'hub-cat-card__stats' }, statItems),
      el('div', { className: 'hub-cat-card__foot' }, footItems),
    ]),
  ]);
}

/** Commercial Membership value showcase + interactive term switch mount and Lifetime companion bar. */
export function membershipUnlockCard(): HTMLElement {
  const stats = brandStats();
  const s = BRAND.pricing.subscription;
  const l = BRAND.pricing.lifetime;

  const pillars = [
    `All ${stats.generators} web generators`,
    `All ${stats.makerworldModels}+ MakerWorld models`,
    'Studio shop photos included',
    'New releases · No credit required',
  ];

  return el('div', { className: 'hub-membership-card' }, [
    el('div', { className: 'hub-membership-card__main' }, [
      el('div', { className: 'hub-membership-card__copy' }, [
        el('p', {
          className: 'vl-label hub-membership-card__eyebrow',
          text: 'Commercial Membership',
        }),
        el('h3', {
          className: 'hub-membership-card__title',
          text: 'Sell physical prints across the full catalogue.',
        }),
        el('ul', { className: 'hub-pillars' }, pillars.map((item) =>
          el('li', { className: 'hub-pillar', text: item }))),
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
          text: `${fmtPrice(s.quarter)}/quarter · ${fmtPrice(s.year)}/year · Cancel any time`,
        }),
        el('div', { className: 'hub-membership-card__actions' }, [
          linkButton({ label: 'Join on MakerWorld', href: BRAND.urls.mwCommercial, emphasis: 'primary', external: true }),
          linkButton({ label: 'Join on Buy Me a Coffee', href: BRAND.urls.buyMeACoffeeMembership, emphasis: 'plain', external: true }),
        ]),
      ]),
    ]),
    el('div', { className: 'hub-membership-card__foot' }, [
      el('p', { className: 'hub-membership-card__lifetime' }, [
        'Selling from one generator? ',
        el('strong', { text: `Lifetime licence · ${fmtPrice(l.one)} once` }),
        ' (prints, digital 3MF & SVG files, offline HTML app).',
      ]),
      linkButton({ label: 'Compare licences', href: '/licences/', emphasis: 'secondary' }),
    ]),
  ]);
}

/** Category filter toolbar, 3-column MakerWorld highlight grid, full-catalogue bar, and Membership card. */
export function catalogueShowcase(models: CatalogueModelInput[] = defaultCatalogueModels()): HTMLElement {
  const stats = brandStats();
  return el('div', { className: 'hub-cat-showcase' }, [
    el('div', { className: 'hub-cat-toolbar' }, [
      el('div', { className: 'hub-filter__scroll', attrs: { 'data-cat-filter': '' } }),
    ]),
    el('div', { className: 'hub-grid hub-grid--3' }, models.map(catalogueCard)),
    el('div', { className: 'hub-cat-more' }, [
      el('p', { className: 'hub-cat-more__copy' }, [
        el('strong', {
          text: `Showing ${models.length} of ${stats.makerworldModels} published models`,
          attrs: { 'data-cat-count': '' },
        }),
        ` · ${stats.printProfiles} print profiles on MakerWorld`,
      ]),
      linkButton({
        label: `See all ${stats.makerworldModels} models on MakerWorld ↗`,
        href: BRAND.urls.makerworld,
        emphasis: 'secondary',
        external: true,
      }),
    ]),
    membershipUnlockCard(),
  ]);
}
